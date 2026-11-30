// Package api 提供家庭点菜系统的 HTTP 接口与内嵌前端的静态服务。
package api

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"io/fs"
	"net"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"familymenu/internal/store"
)

// Version / ReleaseNote / BuildTime 由 scripts/release.py 在编译前写进
// version_gen.go（四段式版本号，末位满 10 进位），这里只留开发态默认值。
var (
	Version     = "dev"
	ReleaseNote = "开发版（未经过 release 脚本）"
	BuildTime   = ""
)

// Server 持有一个 JSON 存储实例和构建时嵌入的前端文件系统。
type Server struct {
	st      *store.Store
	web     fs.FS
	envCode string       // MENU_ACCESS_CODE 环境变量；非空时优先于网页里设置的口令
	events  *eventBroker // SSE 广播器，写操作成功后通知所有在线设备
	limit   *failLimiter // 口令 / PIN 的失败退避

	bootstrapMu     sync.RWMutex
	bootstrapCache  *bootstrapCacheEntry
	staticCache     sync.Map
	// index.html 的渲染结果按 baseURL+路由+状态码缓存：模板含 __SITE_URL__，
	// 每次请求都要做 6 次串替换 + 2 次压缩 + 3 次哈希，结果却从不复用。
	indexCache sync.Map
	thumbMu         sync.Mutex
	thumbCache      map[string]*generatedThumb
	thumbLoads      map[string]*generatedThumbLoad
	thumbGeneration uint64
	backupMu        sync.Mutex

	// 在线更新进度，属于本实例；初值由启动时 CheckRecovery 的返回值注入。
	updateMu    sync.Mutex
	updateState updateStatus

	stopOnce sync.Once
	stopCh   chan struct{} // 关闭时停掉自动备份协程，测试反复建实例不再堆积
}

type bootstrapCacheEntry struct {
	revision   uint64
	date       string
	raw        []byte
	gzip       []byte
	brotli     []byte
	rawETag    string
	gzipETag   string
	brotliETag string
}

// generatedThumb 是旧上传图缺失缩略图时的内存缓存，不写入 /data 卷。
type generatedThumb struct {
	source  string
	modTime int64
	size    int64
	data    []byte
	etag    string
}

type generatedThumbLoad struct {
	done  chan struct{}
	thumb *generatedThumb
	err   error
}

type closeHandler struct {
	http.Handler
	close func()
}

func (h *closeHandler) Close() {
	if h.close != nil {
		h.close()
	}
}

// New 组装全部路由。网页里也能设置访问口令，见 updateSettings。
// initialUpdate 是进程启动时 CheckRecovery 自检出的更新状态（可为 updateStatus{}）。
func New(st *store.Store, web fs.FS, envCode string, initialUpdate ...updateStatus) http.Handler {
	var initial updateStatus
	if len(initialUpdate) > 0 {
		initial = initialUpdate[0]
	}
	s := &Server{
		st: st, web: web, envCode: envCode, events: newEventBroker(), limit: newFailLimiter(),
		thumbCache: make(map[string]*generatedThumb),
		thumbLoads: make(map[string]*generatedThumbLoad),
		updateState: initial,
		stopCh:      make(chan struct{}),
	}

	api := http.NewServeMux()
	api.HandleFunc("GET /api/ping", s.ping)
	api.HandleFunc("GET /api/config", s.config)
	api.HandleFunc("GET /api/changelog", s.changelog)
	api.HandleFunc("GET /api/bootstrap", s.bootstrap)
	api.HandleFunc("GET /api/events", s.streamEvents)

	api.HandleFunc("GET /api/dishes", s.listDishes)
	api.HandleFunc("POST /api/dishes", s.createDish)
	api.HandleFunc("PUT /api/dishes/{id}", s.updateDish)
	api.HandleFunc("DELETE /api/dishes/{id}", s.deleteDish)

	api.HandleFunc("GET /api/members", s.listMembers)
	api.HandleFunc("POST /api/members", s.createMember)
	api.HandleFunc("PUT /api/members/{id}", s.updateMember)
	api.HandleFunc("DELETE /api/members/{id}", s.deleteMember)
	api.HandleFunc("POST /api/members/{id}/pin", s.setMemberPin)
	api.HandleFunc("POST /api/members/{id}/verify", s.verifyMemberPin)

	api.HandleFunc("GET /api/plans", s.listPlans)
	api.HandleFunc("GET /api/plans/{date}", s.getPlan)
	api.HandleFunc("PUT /api/plans/{date}", s.updatePlan)
	api.HandleFunc("POST /api/plans/{date}/orders", s.addOrder)
	api.HandleFunc("POST /api/plans/{date}/orders/batch", s.addOrders)
	api.HandleFunc("PUT /api/plans/{date}/orders/batch", s.setOrdersDone)
	api.HandleFunc("PUT /api/plans/{date}/orders/{orderId}", s.toggleOrder)
	api.HandleFunc("PUT /api/plans/{date}/orders/{orderId}/meal", s.setOrderMeal)
	api.HandleFunc("DELETE /api/plans/{date}/orders/{orderId}", s.removeOrder)

	api.HandleFunc("PUT /api/settings", s.updateSettings)
	api.HandleFunc("POST /api/shopping/marks", s.updateShoppingMarks)
	api.HandleFunc("POST /api/upload", s.upload)
	api.HandleFunc("GET /api/backup", s.exportBackup)
	api.HandleFunc("POST /api/backup", s.importBackup)
	api.HandleFunc("GET /api/export/excel", s.exportExcel)
	api.HandleFunc("GET /api/backups", s.listBackups)
	api.HandleFunc("POST /api/backups/run", s.runBackupNow)

	// 在线自更新：检查 / 进度 / 应用（详见 update.go）
	api.HandleFunc("GET /api/update/check", s.checkUpdate)
	api.HandleFunc("GET /api/update/status", s.updateStatus)
	api.HandleFunc("POST /api/update/apply", s.applyUpdate)
	api.HandleFunc("POST /api/update/proxy-test", s.testProxy)

	// 应用内定时备份：随进程启动，不需要宿主机 cron
	s.startAutoBackup()

	root := http.NewServeMux()
	root.Handle("/api/", s.protect(api))
	root.HandleFunc("POST /thumb-bundle", s.serveThumbBundle)
	root.HandleFunc("/uploads/", s.serveUpload)
	root.HandleFunc("GET /sitemap.xml", s.serveSitemap)
	root.HandleFunc("GET /robots.txt", s.serveRobots)
	root.HandleFunc("/", s.serveFrontend)
	// 最外层压缩：JSON/JS/CSS/HTML 实测能省 65%~80% 传输量（见 gzip.go）
	return &closeHandler{Handler: withSecurityHeaders(withGzip(root)), close: func() {
		s.events.close()
		// 与 SSE 一起停掉自动备份协程：进程退出 / 测试收尾都不留常驻 goroutine。
		s.stopOnce.Do(func() { close(s.stopCh) })
	}}
}

// protect 做两件小事：写接口校验同源，口令开启时校验自定义请求头。
// 家庭场景下默认是开放的；口令只是防止外人随手改菜单，不是加密方案。
func (s *Server) protect(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		isWrite := r.Method != http.MethodGet && r.Method != http.MethodHead
		// 读接口（如 bootstrap）会顺带清理过期订单并落盘，修订号也会变；
		// 所以所有请求都记录修订号，结尾按「是否真的变了」决定是否广播。
		revisionBefore := s.st.Revision()
		if isWrite && !sameOrigin(r) {
			jsonErr(w, http.StatusForbidden, "跨站请求已拒绝")
			return
		}
		// 每次请求都读当前口令，网页里改完立刻生效，不用重启容器。
		// EventSource 无法带自定义请求头，事件流与 ping/config 一样跳过校验；
		// 它只推版本号，不含任何业务数据。
		if code := s.effectiveCode(); code != "" && !publicAPIPath(r.URL.Path) {
			key := "code:" + clientIP(r)
			s.limit.wait(key) // 连续输错后逐步变慢，压制口令爆破
			given := r.Header.Get("X-Access-Code")
			if subtle.ConstantTimeCompare([]byte(given), []byte(code)) != 1 {
				s.limit.Fail(key)
				jsonErr(w, http.StatusUnauthorized, "需要访问口令")
				return
			}
			s.limit.Reset(key)
		}
		sw := &statusWriter{ResponseWriter: w}
		next.ServeHTTP(sw, r)
		// 只有数据真的变了才广播。幂等点菜、重复保存、上传暂存图等 2xx
		// 不应让其它设备白刷新一次；真实写入或读触发的过期清理都会递增修订号。
		if sw.status >= 200 && sw.status < 300 && s.st.Revision() != revisionBefore {
			s.events.publish(r.Header.Get("X-Client-ID"))
		}
	})
}

func publicAPIPath(path string) bool {
	return path == "/api/ping" || path == "/api/config" || path == "/api/events" ||
		path == "/api/update/check" || path == "/api/update/status"
}

// effectiveCode 环境变量优先，其次才是网页里保存到 access.json 的口令。
func (s *Server) effectiveCode() string {
	if s.envCode != "" {
		return s.envCode
	}
	return s.st.AccessCode()
}

func sameOrigin(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	u, err := url.Parse(origin)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return false
	}
	expectedHost := r.Host
	// 反向代理若改写了 Host，必须显式配置公开站点地址。绝不直接信任
	// 客户端可伪造的 X-Forwarded-Host，否则同源保护可被绕过。
	if configured := strings.TrimSpace(os.Getenv("MENU_SITE_URL")); configured != "" {
		if site, err := url.Parse(configured); err == nil && site.Host != "" {
			expectedHost = site.Host
		}
	}
	if expectedHost == "" {
		return false
	}
	// 浏览器会把 Origin 里的默认端口规范化掉（https:443 / http:80），
	// 而 Host 头可能仍带端口。两边都按「去掉默认端口」归一化再比。
	return strings.EqualFold(stripDefaultPort(u.Host, u.Scheme),
		stripDefaultPort(expectedHost, schemeOf(r)))
}

// stripDefaultPort 去掉 scheme 对应的默认端口，保留其余端口用于精确比较。
func stripDefaultPort(host, scheme string) string {
	h, port, err := net.SplitHostPort(host)
	if err != nil {
		return host
	}
	if (scheme == "https" && port == "443") || (scheme == "http" && port == "80") {
		return h
	}
	return host
}

func schemeOf(r *http.Request) string {
	if r.TLS != nil {
		return "https"
	}
	return "http"
}

func (s *Server) ping(w http.ResponseWriter, r *http.Request) {
	jsonOK(w, map[string]any{
		"ok": true, "version": Version, "releaseNote": ReleaseNote, "buildTime": BuildTime,
		"time": time.Now().Format(time.RFC3339),
	})
}

func (s *Server) config(w http.ResponseWriter, r *http.Request) {
	jsonOK(w, map[string]any{
		"version":          Version,
		"releaseNote":      ReleaseNote,
		"buildTime":        BuildTime,
		"accessRequired":   s.effectiveCode() != "",
		"accessEnvManaged": s.envCode != "", // 环境变量控制时，网页里不能改
	})
}

// bootstrap 在一次存储读锁内生成完整首屏快照（含历史计划），
// 再按存储修订号缓存序列化与 gzip 结果。多人同时刷新时不再重复排序、复制和压缩
// 同一份 237 道菜的数据；任意写操作成功后修订号变化，下一次请求自动重建。
func (s *Server) bootstrap(w http.ResponseWriter, r *http.Request) {
	date := today()
	entry := s.cachedBootstrap(date, s.st.Revision())
	if entry == nil {
		s.bootstrapMu.Lock()
		entry = s.bootstrapCache
		if entry == nil || entry.date != date || entry.revision != s.st.Revision() {
			built, err := s.buildBootstrapCache(date)
			if err != nil {
				s.bootstrapMu.Unlock()
				jsonErr(w, http.StatusInternalServerError, "生成数据失败")
				return
			}
			entry = built
			s.bootstrapCache = built
		}
		s.bootstrapMu.Unlock()
	}
	s.serveBootstrap(w, r, entry)
}

func (s *Server) cachedBootstrap(date string, revision uint64) *bootstrapCacheEntry {
	s.bootstrapMu.RLock()
	defer s.bootstrapMu.RUnlock()
	if entry := s.bootstrapCache; entry != nil && entry.date == date && entry.revision == revision {
		return entry
	}
	return nil
}

func (s *Server) buildBootstrapCache(date string) (*bootstrapCacheEntry, error) {
	snapshot := s.st.Bootstrap(date)
	familyID := strings.TrimSpace(snapshot.Settings.FamilyID)
	if familyID == "" {
		familyID = "default"
	}
	payload := map[string]any{
		"version":          Version,
		"releaseNote":      ReleaseNote,
		"buildTime":        BuildTime,
		"accessRequired":   s.effectiveCode() != "",
		"accessEnvManaged": s.envCode != "",
		"revision":         snapshot.Revision,
		"today":            date,
		"familyId":         familyID,
		"settings":         snapshot.Settings,
		"meals":            snapshot.Meals, // 生效的用餐时段配置（含旧数据兜底默认三餐）
		"cuisines":         store.OrderedCuisines(snapshot.Settings.CuisineOrder),
		"dishes":           snapshot.Dishes,
		"members":          snapshot.Members,
		"plan":             snapshot.Plan,
		"plans":            snapshot.Plans,
		"planCount":        snapshot.PlanCount,
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	gzipped, err := gzipBody(body)
	if err != nil {
		return nil, err
	}
	br, err := brotliBody(body)
	if err != nil {
		return nil, err
	}
	sum := sha256.Sum256(body)
	gzipSum := sha256.Sum256(gzipped)
	brotliSum := sha256.Sum256(br)
	return &bootstrapCacheEntry{
		revision:   snapshot.Revision,
		date:       date,
		raw:        body,
		gzip:       gzipped,
		brotli:     br,
		rawETag:    `"` + hex.EncodeToString(sum[:12]) + `"`,
		gzipETag:   `"` + hex.EncodeToString(gzipSum[:12]) + `-gzip"`,
		brotliETag: `"` + hex.EncodeToString(brotliSum[:12]) + `-br"`,
	}, nil
}

func gzipBody(body []byte) ([]byte, error) {
	var buf bytes.Buffer
	zw := gzip.NewWriter(&buf)
	if _, err := zw.Write(body); err != nil {
		return nil, err
	}
	if err := zw.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func (s *Server) serveBootstrap(w http.ResponseWriter, r *http.Request, entry *bootstrapCacheEntry) {
	body, etag := entry.raw, entry.rawETag
	encoding := ""
	acceptEncoding := r.Header.Get("Accept-Encoding")
	if len(entry.brotli) > 0 && acceptsEncoding(acceptEncoding, "br") {
		body, etag = entry.brotli, entry.brotliETag
		encoding = "br"
	} else if len(entry.gzip) > 0 && acceptsEncoding(acceptEncoding, "gzip") {
		body, etag = entry.gzip, entry.gzipETag
		encoding = "gzip"
	}
	w.Header().Set("ETag", etag)
	w.Header().Set("Cache-Control", "private, no-cache")
	w.Header().Set("Vary", "Accept-Encoding")
	if r.Header.Get("If-None-Match") == etag {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Content-Length", strconv.Itoa(len(body)))
	if encoding != "" {
		w.Header().Set("Content-Encoding", encoding)
	}
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(body)
}
