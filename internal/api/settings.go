package api

import (
	"net/http"
	"net/url"
	"strings"
	"time"

	"familymenu/internal/store"
)

func (s *Server) updateSettings(w http.ResponseWriter, r *http.Request) {
	var in struct {
		FamilyName      *string                       `json:"familyName"`
		HiddenCuisines  *[]string                     `json:"hiddenCuisines"`
		CuisineOrder    *[]string                     `json:"cuisineOrder"` // 菜系展示顺序
		Meals           *[]store.MealSlot             `json:"meals"`
		Roster          *store.Roster                 `json:"roster"`      // 每周掌勺 / 洗碗排班
		Pantry          *[]string                     `json:"pantry"`      // 冰箱现有食材
		PantryAdded     *map[string]string            `json:"pantryAdded"` // 食材加入日期
		PantryStock     *map[string]store.PantryStock `json:"pantryStock"`
		AutoBackup      *bool                         `json:"autoBackup"`
		BackupKeep      *int                          `json:"backupKeep"`
		ImageMode       *string                       `json:"imageMode"` // auto / full / thumb
		AutoCheckUpdate *bool                         `json:"autoCheckUpdate"`
		ProxyURL        *string                       `json:"proxyUrl"`
		AccessCode      *string                       `json:"accessCode"` // 空串 = 关闭口令
	}
	if err := decodeBody(w, r, &in); err != nil {
		jsonErr(w, http.StatusBadRequest, err.Error())
		return
	}
	current := s.st.SettingsSnapshot()
	v := current.Settings
	if in.FamilyName != nil {
		name := trimmed(*in.FamilyName, 24)
		if name == "" {
			jsonErr(w, http.StatusBadRequest, "家的名字不能为空")
			return
		}
		v.FamilyName = name
	}
	if in.HiddenCuisines != nil {
		// 去重并只保留确实存在的菜系 key，避免前端手滑写进脏数据。
		known := map[string]bool{}
		for _, c := range store.Cuisines {
			known[c.Key] = true
		}
		seen := map[string]bool{}
		clean := make([]string, 0, len(*in.HiddenCuisines))
		for _, k := range *in.HiddenCuisines {
			if known[k] && !seen[k] {
				seen[k] = true
				clean = append(clean, k)
			}
		}
		v.HiddenCuisines = clean
	}
	if in.CuisineOrder != nil {
		// 只接受已知 key、去重，并把没提到的分类补到末尾，
		// 这样顺序表永远覆盖全部分类，前端不必再兜底。
		known := map[string]bool{}
		for _, c := range store.Cuisines {
			known[c.Key] = true
		}
		seen := map[string]bool{}
		order := make([]string, 0, len(store.Cuisines))
		for _, k := range *in.CuisineOrder {
			k = trimmed(k, 32)
			if !known[k] || seen[k] {
				continue
			}
			seen[k] = true
			order = append(order, k)
		}
		for _, c := range store.Cuisines {
			if !seen[c.Key] {
				order = append(order, c.Key)
			}
		}
		v.CuisineOrder = order
	}
	if in.Meals != nil {
		// 用户自定义餐别：名字、图标、结束时刻都在这里校验，脏数据不落盘。
		normalized, err := store.NormalizeMeals(*in.Meals)
		if err != nil {
			jsonErr(w, http.StatusBadRequest, err.Error())
			return
		}
		v.Meals = normalized
	}
	if in.Roster != nil {
		// 排班里只保留合法星期与真实存在的成员，删掉不存在的 ID
		v.Roster = store.NormalizeRoster(*in.Roster, current.Members)
	}
	if in.AutoBackup != nil {
		v.AutoBackup = *in.AutoBackup
	}
	if in.BackupKeep != nil {
		k := *in.BackupKeep
		if k < 1 {
			k = 1
		}
		if k > 60 {
			k = 60
		}
		v.BackupKeep = k
	}
	if in.ProxyURL != nil {
		raw := strings.TrimSpace(*in.ProxyURL)
		if raw == "" {
			v.ProxyURL = ""
		} else {
			u, err := url.Parse(raw)
			if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https" && u.Scheme != "socks5") {
				jsonErr(w, http.StatusBadRequest, "代理地址格式应为 http://IP:端口 或 socks5://IP:端口")
				return
			}
			v.ProxyURL = raw
		}
	}
	if in.AutoCheckUpdate != nil {
		v.AutoCheckUpdate = in.AutoCheckUpdate
	}
	if in.ImageMode != nil {
		mode := strings.TrimSpace(strings.ToLower(*in.ImageMode))
		if mode == "" {
			mode = "auto"
		}
		if mode != "auto" && mode != "full" && mode != "thumb" {
			jsonErr(w, http.StatusBadRequest, "图片模式只能是 auto / full / thumb")
			return
		}
		v.ImageMode = mode
	}
	if in.PantryAdded != nil {
		// 只保留合法日期（YYYY-MM-DD），最多 200 项，避免脏数据把设置撑大
		clean := make(map[string]string, len(*in.PantryAdded))
		for k, v := range *in.PantryAdded {
			name := stripControl(strings.TrimSpace(k))
			if name == "" || len(name) > 20 {
				continue
			}
			date := strings.TrimSpace(v)
			if _, err := time.Parse("2006-01-02", date); err != nil {
				continue
			}
			if len(clean) >= 200 {
				break
			}
			clean[name] = date
		}
		v.PantryAdded = clean
	}
	if in.Pantry != nil {
		// 冰箱食材：走统一的 trimmed，顺带剥离控制字符（只做 TrimSpace 会漏 NUL）
		seen := map[string]bool{}
		clean := make([]string, 0, len(*in.Pantry))
		for _, raw := range *in.Pantry {
			item := trimmed(raw, 12)
			if item == "" || seen[item] {
				continue
			}
			seen[item] = true
			clean = append(clean, item)
			if len(clean) >= 40 {
				break
			}
		}
		v.Pantry = clean
	}
	if in.PantryStock != nil {
		clean := make(map[string]store.PantryStock, len(*in.PantryStock))
		for rawName, stock := range *in.PantryStock {
			name := stripControl(strings.TrimSpace(rawName))
			if name == "" || len(name) > 20 || len(clean) >= 40 {
				continue
			}
			if stock.Quantity < 0 || stock.Quantity > 100000 {
				stock.Quantity = 0
			}
			stock.Unit = strings.TrimSpace(stock.Unit)
			switch stock.Unit {
			case "", "g", "kg", "ml", "l", "个", "根", "袋", "盒", "瓶", "把", "块", "片":
			default:
				stock.Unit = ""
			}
			if stock.Added != "" {
				if _, err := time.Parse("2006-01-02", stock.Added); err != nil {
					stock.Added = ""
				}
			}
			if stock.Expires != "" {
				if _, err := time.Parse("2006-01-02", stock.Expires); err != nil {
					stock.Expires = ""
				}
			}
			clean[name] = stock
		}
		v.PantryStock = clean
	}
	// 访问口令：先校验（失败不产生任何改动），设置保存成功后再写独立文件。
	var newCode *string
	if in.AccessCode != nil {
		if s.envCode != "" {
			jsonErr(w, http.StatusBadRequest, "访问口令由服务端环境变量 MENU_ACCESS_CODE 控制，请在 docker-compose.yml 里修改")
			return
		}
		// 口令允许符号与内部空格，但控制字符必须去掉：它无法通过 HTTP 头传输，
		// 存进去等于设了一个谁都输不对的口令。
		c := stripControl(strings.TrimSpace(*in.AccessCode))
		// 空串 = 关闭口令；非空时与前端保持一致至少 4 字符，
		// 否则绕过 UI 直接调 API 可设 1 字符弱口令。
		if c != "" && len([]rune(c)) < 4 {
			jsonErr(w, http.StatusBadRequest, "访问口令至少 4 个字符")
			return
		}
		if len([]rune(c)) > 64 {
			jsonErr(w, http.StatusBadRequest, "访问口令最多 64 个字符")
			return
		}
		newCode = &c
	}
	saved, err := s.st.SaveSettings(v)
	if err != nil {
		jsonErr(w, http.StatusInternalServerError, "保存设置失败")
		return
	}
	if newCode != nil {
		if err := s.st.SetAccessCode(*newCode); err != nil {
			jsonErr(w, http.StatusInternalServerError, "保存访问口令失败")
			return
		}
	}
	jsonOK(w, saved)
}
