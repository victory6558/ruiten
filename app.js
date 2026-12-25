/*
 * 瑞腾资源库 · 页面渲染逻辑
 *
 * 这个文件只负责“怎么显示”。标题、分类、资源等内容请到 data.js 或本地内容编辑器修改。
 * 本地预览（index.html?preview=1）会读取编辑器保存在浏览器里的草稿，不会改动线上页面。
 */
(function () {
  "use strict";

  var DRAFT_KEY = "ruiten-editor-draft-v1";
  var isLocalHost = location.hostname === "127.0.0.1" || location.hostname === "localhost";
  var isPreviewMode = isLocalHost && new URLSearchParams(location.search).get("preview") === "1";

  function readPreviewDraft() {
    if (!isPreviewMode) return null;
    try {
      var raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return null;
      var draft = JSON.parse(raw);
      if (draft && draft.data && typeof draft.data === "object") return draft.data;
    } catch (error) {
      console.warn("读取本地预览草稿失败，已回退到 data.js。", error);
    }
    return null;
  }

  var data = readPreviewDraft() || window.SITE_DATA;
  if (!data) {
    document.body.innerHTML = '<p style="padding:40px;text-align:center">站点数据加载失败，请检查 data.js 是否存在。</p>';
    return;
  }

  var site = data.site || {};
  var config = data.config || {};
  var categories = Array.isArray(data.categories) ? data.categories : [];
  var resources = Array.isArray(data.resources) ? data.resources : [];

  var curCat = "全部";
  var keyword = "";
  var curDate = "";

  var catGrid = document.getElementById("catGrid");
  var cardGrid = document.getElementById("cardGrid");
  var resultCount = document.getElementById("resultCount");
  var searchInput = document.getElementById("searchInput");
  var dailyDates = document.getElementById("dailyDates");
  var dailyList = document.getElementById("dailyList");

  var HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return HTML_ESCAPES[ch];
    });
  }

  function safeHttpUrl(value) {
    var raw = String(value == null ? "" : value).trim();
    if (!/^https?:\/\//i.test(raw)) return "";
    try {
      var url = new URL(raw);
      return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
    } catch (error) {
      return "";
    }
  }

  function setText(id, value) {
    var node = document.getElementById(id);
    if (node) node.textContent = value == null ? "" : String(value);
  }

  function readStoredNoticeUntil() {
    try {
      return Number(localStorage.getItem("ruiteng_notice_hide_until") || 0);
    } catch (error) {
      return 0;
    }
  }

  /* ---------- 站点文案（可在外层内容编辑器的“站点文案”里修改） ---------- */

  function renderSiteCopy() {
    document.title = site.pageTitle || site.brandName || "瑞腾资源库";
    var meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute("content", site.metaDescription || "");

    setText("brandName", site.brandName || "瑞腾资源库");
    setText("brandSub", site.brandSub || "");
    setText("heroPill", site.heroPill || "");
    setText("heroTagline", site.heroTagline || "");

    var heroTitle = document.getElementById("heroTitle");
    if (heroTitle) {
      heroTitle.textContent = "";
      heroTitle.appendChild(document.createTextNode(site.heroTitleLead || ""));
      var highlight = document.createElement("span");
      highlight.textContent = site.heroTitleHighlight || "";
      heroTitle.appendChild(highlight);
    }

    if (searchInput) searchInput.placeholder = site.searchPlaceholder || "";

    setText("noticeBarTitle", site.noticeBarTitle || "");
    setText("noticeBarText", site.noticeBarText || "");
    setText("footerLine1", site.footerLine1 || "");
    setText("footerLine2", site.footerLine2 || "");
    setText("noticeTitle", site.noticeTitle || "公告");
    setText("noticeIntro", site.noticeIntro || "");
    setText("noticeWarn", site.noticeWarn || "");

    var noticeList = document.getElementById("noticeList");
    if (noticeList) {
      noticeList.innerHTML = (Array.isArray(site.noticeItems) ? site.noticeItems : [])
        .map(function (item) { return "<li>" + esc(item) + "</li>"; })
        .join("");
    }

    var quickBox = document.getElementById("quickCategories");
    if (quickBox) {
      var quickItems = (Array.isArray(site.quickCategories) ? site.quickCategories : []).filter(function (item) {
        return item && categories.indexOf(item.category) !== -1;
      });
      quickBox.innerHTML = quickItems.length
        ? quickItems.map(function (item) {
            return '<button type="button" class="side-item" data-action="quick-cat" data-cat="' +
              esc(item.category) + '">' + esc(item.icon || "🔗") + " " + esc(item.category) + "</button>";
          }).join("")
        : '<div class="side-desc">暂无快捷分类入口</div>';
    }
  }

  /* ---------- 分类、卡片、每日更新 ---------- */

  function tierLabel(tier) {
    if (tier === "direct") return '<span class="tier-tag t-direct">免费直链</span>';
    if (tier === "task") return '<span class="tier-tag t-task">软件任务免费</span>';
    return '<span class="tier-tag t-original">原创/群内</span>';
  }

  function renderCategories() {
    var counts = Object.create(null);
    resources.forEach(function (resource) {
      counts[resource.category] = (counts[resource.category] || 0) + 1;
    });

    var allBtn = '<button type="button" class="cat-chip ' + (curCat === "全部" ? "active" : "") +
      '" data-cat="全部">全部分类 <small>' + resources.length + "</small></button>";
    var list = categories.map(function (category) {
      var count = counts[category] || 0;
      return '<button type="button" class="cat-chip ' + (curCat === category ? "active" : "") +
        '" data-cat="' + esc(category) + '">' + esc(category) + " <small>" + count + "</small></button>";
    }).join("");

    catGrid.innerHTML = allBtn + list;
  }

  function filteredResources() {
    return resources.filter(function (resource) {
      var okCat = curCat === "全部" || resource.category === curCat;
      var haystack = [
        resource.title,
        resource.desc,
        resource.category,
        resource.submitter,
        resource.authorName
      ].concat(Array.isArray(resource.tags) ? resource.tags : []).join(" ").toLowerCase();
      var okKeyword = !keyword || haystack.indexOf(keyword) !== -1;
      return okCat && okKeyword;
    }).sort(function (a, b) {
      return String(b.date || "").localeCompare(String(a.date || ""));
    });
  }

  function renderCards() {
    var list = filteredResources();
    resultCount.textContent = "共找到 " + list.length + " 条资源";

    if (!list.length) {
      cardGrid.innerHTML = '<p style="grid-column:1/-1;text-align:center;color:#64748b;padding:34px 0">暂无匹配资源，可切换分类、搜索关键词，或加企微群反馈需求。</p>';
      return;
    }

    cardGrid.innerHTML = list.map(function (resource) {
      var id = esc(resource.id || "");
      var tags = Array.isArray(resource.tags) ? resource.tags : [];
      return '\n      <article class="card" id="resource-' + id + '">\n' +
        (resource.badge ? '        <div class="card-badge">' + esc(resource.badge) + "</div>\n" : "") +
        '        <div class="card-top">\n' +
        '          <div class="card-icon ' + esc(resource.iconClass || "") + '">' + esc(resource.icon || "📘") + "</div>\n" +
        "          <div>\n" +
        '            <div class="card-title">' + esc(resource.title || "未命名资源") + "</div>\n" +
        '            <div class="card-meta">' + esc(resource.category || "未分类") + " · 更新于 " + esc(resource.date || "未设置") + "</div>\n" +
        "          </div>\n" +
        "        </div>\n" +
        '        <div class="card-desc">' + esc(resource.desc || "") + "</div>\n" +
        '        <div class="tag-row">' + tags.map(function (tag) {
          return '<span class="tag">#' + esc(tag) + "</span>";
        }).join("") + "</div>\n" +
        '        <div class="card-foot">\n' +
        "          <span>投稿：" + esc(resource.submitter || "瑞腾整理") + " · 原作者：" + esc(resource.authorName || "未标注") + "</span>\n" +
        "          " + tierLabel(resource.tier) + "\n" +
        "        </div>\n" +
        '        <div class="card-actions">\n' +
        '          <button type="button" class="mini-btn ghost" data-action="detail" data-id="' + id + '">详情/作者</button>\n' +
        '          <button type="button" class="mini-btn" data-action="resource" data-id="' + id + '">' +
          (resource.tier === "direct" ? "免费保存 →" : "获取方式 →") + "</button>\n" +
        "        </div>\n" +
        "      </article>\n    ";
    }).join("");
  }

  function renderDaily() {
    var dates = Array.from(new Set(resources.map(function (resource) { return resource.date; }).filter(Boolean)))
      .sort(function (a, b) { return String(b).localeCompare(String(a)); });
    if (!curDate || dates.indexOf(curDate) === -1) curDate = dates[0] || "";

    dailyDates.innerHTML = dates.map(function (date) {
      return '<button type="button" class="date-chip ' + (date === curDate ? "active" : "") +
        '" data-date="' + esc(date) + '">' + esc(date) + "</button>";
    }).join("");

    var todayList = resources.filter(function (resource) { return resource.date === curDate; });
    dailyList.innerHTML = todayList.length
      ? todayList.map(function (resource) {
          return '<button type="button" class="daily-link" data-action="resource" data-id="' + esc(resource.id || "") + '">' +
            "<i>[" + esc(resource.category || "未分类") + "]</i>" +
            "<span>" + esc(resource.title || "未命名资源") + "</span></button>";
        }).join("")
      : '<p style="grid-column:1/-1;color:#64748b;font-size:13px;padding:6px 0">当天暂时没有更新。</p>';
  }

  /* ---------- 资源获取与详情 ---------- */

  function wechatBlock() {
    var tip = config.wechatTip == null ? "" : String(config.wechatTip);
    var qr = config.wechatQr
      ? '<img src="' + esc(config.wechatQr) + '" alt="瑞腾企业微信二维码" style="width:190px;height:190px;object-fit:contain;display:block;margin:14px auto;border-radius:14px;border:1px solid #dbeafe">'
      : '<div class="tip-placeholder" style="width:190px;height:190px;margin:14px auto">这里放瑞腾企业微信二维码<br>（代码顶部 CONFIG.wechatQr 填 ./文件名）</div>';
    return qr + '<p style="text-align:center">' + esc(tip) + "</p>";
  }

  function openWechat() {
    showInfo("加瑞腾企业微信 · 进专属群",
      "<p>添加下方瑞腾客服企业微信，备注“资源 / 投稿”，拉你进每日更新专属群，领取任务免费资源与原创项目说明。</p>" + wechatBlock());
  }

  function openResource(id) {
    var resource = resources.find(function (item) { return item.id === id; });
    if (!resource) return;

    if (resource.tier === "direct") {
      var url = safeHttpUrl(resource.link);
      if (url) {
        window.open(url, "_blank", "noopener,noreferrer");
      } else {
        showInfo(resource.title || "资源链接", '<div class="warn-box">该资源暂未填写有效的 http(s) 链接，请联系瑞腾补充。</div>');
      }
      return;
    }

    if (resource.tier === "task") {
      showInfo(resource.title, '\n        <div class="warn-box">该项目为“任务免费”：仅需下载大厂正规软件即可免费获取，不需要额外付费。</div>\n' +
        "        <p>" + esc(resource.desc || "") + "</p>\n" +
        "        <p>获取步骤：添加瑞腾客服企业微信 → 备注“任务免费” → 按正规流程完成软件下载/注册 → 拉你进专属群领取资源。</p>\n" +
        "        " + wechatBlock() + "\n      ");
      return;
    }

    showInfo(resource.title, "\n      <p>" + esc(resource.desc || "") + "</p>\n" +
      "      <p>这是本站独家原创/群内专属项目，请添加瑞腾企业微信进专属群获取说明与领取方式。</p>\n" +
      "      " + wechatBlock() + "\n    ");
  }

  function openDetail(id) {
    var resource = resources.find(function (item) { return item.id === id; });
    if (!resource) return;

    var tipHtml = resource.authorTipImg
      ? '<img class="tip-img" src="' + esc(resource.authorTipImg) + '" alt="原作者赞赏码">'
      : '<div class="tip-placeholder">原作者暂未提供赞赏码<br>可先通过联系方式联系</div>';

    var linkHtml = resource.link
      ? '<div class="link-line"><input value="' + esc(resource.link) + '" readonly id="copyLink" aria-label="资源链接"><button type="button" class="mini-btn" data-action="copy-link">复制链接</button></div>'
      : '<p style="color:#64748b">此资源为任务免费/群内领取，请点击“获取方式”。</p>';

    var tags = Array.isArray(resource.tags) ? resource.tags : [];

    showInfo(resource.title, '\n      <div class="detail-block">\n' +
      "        <div><b>分类：</b>" + esc(resource.category || "未分类") + "</div>\n" +
      "        <div><b>标签：</b>" + tags.map(function (tag) { return "#" + esc(tag); }).join(" ") + "</div>\n" +
      "        <div><b>更新日期：</b>" + esc(resource.date || "未设置") + "</div>\n" +
      "        <div><b>投稿人：</b>" + esc(resource.submitter || "瑞腾整理") + "</div>\n" +
      '        <div style="margin-top:6px">' + esc(resource.desc || "") + "</div>\n" +
      "      </div>\n" +
      '      <div class="detail-block">\n' +
      "        <b>资源链接 / 获取方式</b>\n" +
      "        " + linkHtml + "\n" +
      '        <div style="margin-top:8px">\n' +
      '          <button type="button" class="mini-btn" data-action="resource" data-id="' + esc(resource.id || "") + '">立即获取</button>\n' +
      "        </div>\n" +
      "      </div>\n" +
      '      <div class="detail-block">\n' +
      "        <b>原作者信息</b>\n" +
      '        <div class="author-box" style="margin-top:8px">\n' +
      '          <div class="author-info">\n' +
      "            <div><b>原作者：</b>" + esc(resource.authorName || "未标注") + "</div>\n" +
      "            <div><b>来源：</b>" + esc(resource.authorSource || "未提供") + "</div>\n" +
      "            <div><b>联系方式：</b>" + esc(resource.authorContact || "未提供") + "</div>\n" +
      '            <div style="margin-top:6px;color:#64748b;font-size:12.5px">' + esc(resource.authorTipText || "赞赏完全自愿，本站不经手资金。") + "</div>\n" +
      "          </div>\n" +
      "          <div>" + tipHtml + "</div>\n" +
      "        </div>\n" +
      "      </div>\n" +
      '      <div class="warn-box">⚠️ 若网盘内出现额外收费、陌生外跳或非原作者收款码，请勿点击付款，谨防上当受骗。</div>\n    ');
  }

  function fallbackCopy(text) {
    try {
      var area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(area);
      return ok;
    } catch (error) {
      return false;
    }
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (error) {
      /* 无 HTTPS 权限时退回 execCommand */
    }
    return fallbackCopy(text);
  }

  async function copyLink() {
    var input = document.getElementById("copyLink");
    if (!input) return;
    input.select();
    var ok = await copyText(input.value);
    alert(ok ? "链接已复制" : "复制失败，请手动复制链接");
  }

  function openSubmit() {
    var template = "【瑞腾资源库投稿】\n资源标题：\n所属分类（15选1）：" + categories.join(" / ") +
      "\n标签：\n资源简介：\n网盘链接：\n原作者昵称：\n来源网站/平台：\n原作者联系方式（可选）：\n原作者赞赏码图片（可选）：\n投稿人昵称：";

    var formUrl = safeHttpUrl(config.submitFormUrl);
    var email = String(config.submitEmail || "").trim();
    if (email.toLowerCase() === "your@email.com") email = "";

    var actions = '<button type="button" class="mini-btn" data-action="copy-template">复制投稿模板</button>' +
      '<button type="button" class="mini-btn" data-action="open-wechat">发给瑞腾企微</button>';
    if (formUrl) {
      actions += '<a class="mini-btn" style="text-decoration:none" href="' + esc(formUrl) + '" target="_blank" rel="noopener">打开投稿表单</a>';
    }
    if (email) {
      actions += '<a class="mini-btn ghost" style="text-decoration:none" href="mailto:' + esc(email) + '">发邮件投稿</a>';
    }

    showInfo("投稿资源 · 规范与说明", '\n      <p>欢迎投稿优质、合规资源。审核通过后会发布到对应分类与每日更新板块，并标注投稿人、原作者与来源。</p>\n' +
      "      <ul>\n" +
      "        <li>不得包含盗版侵权、破解、违法违规内容。</li>\n" +
      "        <li>如展示原作者赞赏码，须确保已获原作者同意，赞赏完全自愿，本站不经手资金、不担保交易。</li>\n" +
      "        <li>投稿即表示你有权分享该资源或已获授权，版权责任由投稿人承担。</li>\n" +
      "      </ul>\n" +
      '      <div class="detail-block">\n' +
      "        <b>投稿模板（复制后发给企微或邮箱）</b>\n" +
      '        <textarea id="submitTemplate" style="width:100%;height:150px;margin-top:8px;border:1px solid #dbeafe;border-radius:10px;padding:10px;font-size:12.5px">' + esc(template) + "</textarea>\n" +
      '        <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">' + actions + "</div>\n" +
      "      </div>\n" +
      '      <p style="color:#64748b">说明：纯静态网站不能直接把表单写入页面，需要通过企微/表单/邮箱收集后，审核后把资源加到数据文件里。</p>\n    ');
  }

  async function copyTemplate() {
    var el = document.getElementById("submitTemplate");
    if (!el) return;
    el.select();
    var ok = await copyText(el.value);
    alert(ok ? "投稿模板已复制" : "复制失败，请手动选择文本复制");
  }

  function showInfo(title, html) {
    document.getElementById("infoTitle").innerText = title || "";
    document.getElementById("infoBody").innerHTML = html;
    document.getElementById("infoModal").classList.add("show");
  }

  function closeInfo() {
    document.getElementById("infoModal").classList.remove("show");
  }

  /* ---------- 公告与 24 小时不再提示 ---------- */

  var NOTICE_KEY = "ruiteng_notice_hide_until";

  function openNotice() { document.getElementById("noticeModal").classList.add("show"); }
  function closeNotice() { document.getElementById("noticeModal").classList.remove("show"); }

  function hideNotice24h() {
    try {
      localStorage.setItem(NOTICE_KEY, String(Date.now() + 24 * 60 * 60 * 1000));
    } catch (error) {
      /* 无法写入 localStorage 时，本次仍然关闭弹窗 */
    }
    closeNotice();
  }

  function checkNotice() {
    if (Date.now() > readStoredNoticeUntil()) openNotice();
  }

  function quickCat(cat) {
    curCat = cat;
    renderCategories();
    renderCards();
    document.getElementById("projects").scrollIntoView({ behavior: "smooth" });
  }

  /* ---------- 事件绑定 ---------- */

  catGrid.addEventListener("click", function (event) {
    var btn = event.target.closest(".cat-chip");
    if (!btn) return;
    curCat = btn.dataset.cat;
    renderCategories();
    renderCards();
  });

  dailyDates.addEventListener("click", function (event) {
    var btn = event.target.closest(".date-chip");
    if (!btn) return;
    curDate = btn.dataset.date;
    renderDaily();
  });

  searchInput.addEventListener("input", function (event) {
    keyword = event.target.value.trim().toLowerCase();
    renderCards();
  });

  document.addEventListener("click", function (event) {
    var trigger = event.target.closest("[data-action]");
    if (!trigger) return;

    switch (trigger.dataset.action) {
      case "open-wechat": openWechat(); break;
      case "open-submit": openSubmit(); break;
      case "open-notice": openNotice(); break;
      case "close-notice": closeNotice(); break;
      case "hide-notice-24h": hideNotice24h(); break;
      case "close-info": closeInfo(); break;
      case "quick-cat": quickCat(trigger.dataset.cat); break;
      case "resource": openResource(trigger.dataset.id); break;
      case "detail": openDetail(trigger.dataset.id); break;
      case "copy-link": copyLink(); break;
      case "copy-template": copyTemplate(); break;
      default: return;
    }

    if (trigger.tagName === "A") event.preventDefault();
  });

  document.querySelectorAll(".modal-mask").forEach(function (mask) {
    mask.addEventListener("click", function (event) {
      if (event.target === mask) mask.classList.remove("show");
    });
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      closeNotice();
      closeInfo();
    }
  });

  if (isPreviewMode) {
    /* 预览窗口被刷新草稿时，用 storage 事件刷新页内数据（外部新标签页打开时也会自动同步）。 */
    window.addEventListener("storage", function (event) {
      if (!event.key || event.key === DRAFT_KEY) location.reload();
    });
  }

  /* ---------- 初始化 ---------- */

  renderSiteCopy();
  renderCategories();
  renderCards();
  renderDaily();
  if (!isPreviewMode) checkNotice();
})();
