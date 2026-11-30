"use strict"

const views = new Map([...document.querySelectorAll("[data-panel]")].map(view => [view.dataset.panel, view]))
const navigationLinks = document.querySelectorAll(".launcher-tabs [data-view], .portal-sidebar [data-view]")
window.speLocalPortal = location.origin.startsWith("http://127.0.0.1:") && location.pathname.startsWith("/portal/")

function showView(focusHeading = false) {
  const requested = location.hash.slice(1)
  const active = views.get(requested) || views.get("home")
  for (const view of views.values()) view.hidden = view !== active
  for (const link of navigationLinks) {
    if (link.dataset.view === active.dataset.panel) link.setAttribute("aria-current", "page")
    else link.removeAttribute("aria-current")
  }
  const heading = active.querySelector("h1")
  document.title = "Survival Project: Einherjar｜" + heading.textContent
  if (focusHeading) heading.focus({ preventScroll: !matchMedia("(max-width: 640px)").matches })
}

window.addEventListener("hashchange", () => showView(true))
showView()

if (window.speLocalPortal) connectPlayerPortal()

function connectPlayerPortal() {
  const login = document.querySelector("#login-form")
  const loginButton = document.querySelector("#login-submit")
  const loginStatus = document.querySelector("#login-status")
  const logout = document.querySelector("#logout")
  const content = document.querySelector("#guild-content")
  const feedback = element("p", "", "guild-feedback")
  feedback.setAttribute("role", "status")
  content.before(feedback)
  document.querySelector("#local-portal-link").hidden = true
  let busy = false

  function element(tag, text, style) {
    const node = document.createElement(tag)
    if (text !== undefined) node.textContent = text
    if (style) node.className = style
    return node
  }

  function card(title) {
    const section = element("section", undefined, "guild-card")
    section.append(element("h2", title))
    return section
  }

  function button(label, action, options = {}) {
    const btn = element("button", label, "register-button")
    btn.type = "button"
    if (options.danger) btn.classList.add("guild-remove")
    btn.addEventListener("click", action)
    return btn
  }

  function field(title, input) {
    const label = element("label", title)
    label.append(input)
    return label
  }

  function number(min, max, value) {
    const input = element("input")
    Object.assign(input, { type: "number", min, max, value, required: true })
    return input
  }

  function submit(form, label, handler) {
    const btn = element("button", label, "register-button")
    btn.type = "submit"
    form.append(btn)
    form.addEventListener("submit", event => {
      event.preventDefault()
      handler()
    })
  }

  const roles = { leader: "會長", deputy: "副會長", member: "會員" }
  const format = new Intl.NumberFormat("zh-TW")

  async function update(action, args = {}) {
    if (busy) return
    busy = true
    loginButton.disabled = true
    feedback.textContent = ""
    try {
      const options = { mode: "same-origin", redirect: "error", cache: "no-store", credentials: "same-origin" }
      if (action) Object.assign(options, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...args }),
      })
      let response = await fetch("./api", options)
      let state = await response.json()
      if (!action && response.ok && state.user) {
        response = await fetch("./api", { ...options, method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "refresh" }) })
        state = await response.json()
      }
      if (!response.ok) throw new Error(state.error || "本機玩家服務暫時無法使用。")
      if (action === "login") login.reset()
      render(state)
      if (action && !["login", "logout"].includes(action)) {
        feedback.dataset.error = "false"
        feedback.textContent = "已更新公會資料。"
      }
    } catch (error) {
      const message = error instanceof SyntaxError || error instanceof TypeError
        ? "本機玩家服務暫時無法連線。" : error.message
      if (!action) loginStatus.textContent = message
      if (action === "login") loginStatus.textContent = message
      feedback.dataset.error = "true"
      feedback.textContent = message
    } finally {
      busy = false
      loginButton.disabled = false
    }
  }

  function render(state) {
    login.hidden = Boolean(state.user)
    logout.hidden = !state.user
    loginStatus.textContent = state.user ? "已登入 " + state.user : "請用遊戲帳號登入。"
    content.replaceChildren()
    if (!state.user) {
      content.append(element("p", "登入後即可建立公會、提交加入申請或查看公會資料。"))
      return
    }
    if (!state.guild) {
      const panel = card("建立公會")
      const form = element("form")
      const name = element("input")
      Object.assign(name, { type: "text", maxLength: 32, required: true })
      form.append(field("公會名稱", name))
      submit(form, "建立公會", () => update("create", { name: name.value }))
      panel.append(form)
      const directory = card("加入公會")
      const list = element("ul", undefined, "guild-list")
      for (const guild of state.guilds) {
        const row = element("li", guild.name + "　" + guild.members + "／" + guild.capacity)
        const actions = element("div", undefined, "guild-actions")
        const btn = button(Number(guild.applied) ? "已提交申請" : Number(guild.approval_required) ? "申請加入" : "加入",
          () => update("join", { guild: Number(guild.id) }))
        btn.disabled = Boolean(Number(guild.applied))
        actions.append(btn)
        row.append(actions)
        list.append(row)
      }
      directory.append(list.childElementCount ? list : element("p", "目前沒有可加入的公會。"))
      content.append(panel, directory)
      return
    }

    const { guild, member, members, totals, history, applications, offlineTracking } = state
    const isLeader = member.role === "leader"
    const roleName = player => Number(player.is_officer) ? "幹部" : roles[player.role]
    const canManageOfficers = isLeader || (member.role === "deputy" && Boolean(Number(guild.deputy_manage_officers)))
    content.append(element("h2", guild.name + " · " + roleName(member)))
    const stats = element("div", undefined, "guild-grid guild-stats")
    for (const [title, value] of [
      ["公會人數", members.length + "／" + guild.capacity],
      ["公會總貢獻", format.format(totals.total)],
      ["個人貢獻", format.format(totals.personal)],
    ]) {
      const box = element("div", undefined, "guild-card")
      box.append(element("div", title), element("strong", value))
      stats.append(box)
    }
    content.append(stats)

    const settings = element("div", undefined, "guild-grid")
    const notice = card("公會公告")
    if (isLeader) {
      const form = element("form")
      const input = element("textarea")
      input.value = guild.announcement
      input.maxLength = 500
      form.append(field("公告內容", input))
      submit(form, "儲存公告", () => update("announcement", { announcement: input.value }))
      notice.append(form)
    } else {
      notice.append(element("p", guild.announcement || "目前沒有公會公告。", "guild-announcement"))
    }
    const rules = card(isLeader ? "加入與自動剔除設定" : "公會規則")
    const offline = number(0, 365, guild.offline_days)
    const noPoints = number(0, 365, guild.no_points_days)
    const check = element("input")
    check.type = "checkbox"
    check.checked = Boolean(Number(guild.approval_required))
    const capacity = number(members.length, 1000, guild.capacity)
    const deputyOfficers = element("input")
    deputyOfficers.type = "checkbox"
    deputyOfficers.checked = Boolean(Number(guild.deputy_manage_officers))
    if (isLeader) {
      const form = element("form")
      form.append(field("公會人數上限", capacity), field("加入須經會長審核", check),
        field("未上線天數", offline), field("未獲得公會點數天數", noPoints),
        field("允許副會長設定幹部及幹部稱號", deputyOfficers))
      form.append(element("p", offlineTracking
        ? "輸入 0 停用。重新讀取公會時檢查已記錄的遊戲登入。公會點數尚未接通。"
        : "輸入 0 停用。遊戲登入與公會點數尚無紀錄，規則已儲存等待資料。"))
      submit(form, "儲存規則", () => update("rules", {
        capacity: capacity.valueAsNumber, approval: Number(check.checked),
        offline: offline.valueAsNumber, noPoints: noPoints.valueAsNumber, deputyOfficers: Number(deputyOfficers.checked),
      }))
      rules.append(form)
    } else {
      const days = value => Number(value) ? value + " 天" : "停用"
      rules.append(element("p", "公會人數上限 " + guild.capacity + " 人"),
        element("p", "未上線 " + days(guild.offline_days) + "／未獲公會點數 " + days(guild.no_points_days)),
        element("p", offlineTracking ? "未上線以已記錄的遊戲登入計算。" : "自動剔除規則尚待遊戲活動資料接通。"))
    }
    settings.append(notice, rules)
    content.append(settings)

    if (isLeader) {
      const pending = card("加入申請")
      const list = element("ul", undefined, "guild-list")
      for (const applicant of applications) {
        const row = element("li", applicant.name)
        const actions = element("div", undefined, "guild-actions")
        const target = { user: Number(applicant.user_id) }
        actions.append(button("核准", () => update("approve", target)), button("拒絕", () => update("reject", target)))
        row.append(actions)
        list.append(row)
      }
      pending.append(list.childElementCount ? list : element("p", "目前沒有待審核的申請。"))
      content.append(pending)
    }

    const roster = card("公會人員與稱號")
    const rosterList = element("ul", undefined, "guild-list")
    for (const player of members) {
      const officer = Boolean(Number(player.is_officer))
      const titles = [officer ? player.officer_title : "", player.title].filter(Boolean)
      const row = element("li", player.name + "　" + roleName(player) + (titles.length ? " · " + titles.join("。") : "")
        + "　貢獻 " + format.format(player.points))
      const user = Number(player.user_id)
      if (user === Number(member.user_id)) {
        const form = element("form", undefined, "guild-title-form")
        const title = element("input")
        Object.assign(title, { type: "text", maxLength: 24, value: player.title, placeholder: "個人稱號" })
        title.setAttribute("aria-label", "我的個人稱號")
        form.append(title)
        submit(form, "儲存個人稱號", () => update("title", { user, title: title.value }))
        row.append(form)
      }
      if (canManageOfficers && player.role === "member") {
        const form = element("form", undefined, "guild-title-form")
        const title = element("input")
        Object.assign(title, { type: "text", maxLength: 24, value: player.officer_title, placeholder: "幹部稱號" })
        title.setAttribute("aria-label", player.name + " 的幹部稱號")
        form.append(title)
        submit(form, officer ? "儲存幹部稱號" : "設為幹部", () =>
          update("officer", { user, enabled: 1, officerTitle: title.value }))
        row.append(form)
        if (officer) row.append(button("撤銷幹部", () => update("officer", { user, enabled: 0 })))
      }
      if (isLeader && player.role !== "leader") {
        const actions = element("div", undefined, "guild-actions")
        actions.append(button(player.role === "deputy" ? "撤銷副會長" : "設為副會長", () => update("deputy", { user })),
          button("踢除", () => {
            if (confirm("確定要移除 " + player.name + "？")) update("kick", { user })
          }, { danger: true }))
        row.append(actions)
      }
      rosterList.append(row)
    }
    roster.append(rosterList)
    const weekly = card("每週貢獻紀錄")
    const weeks = new Map()
    for (const entry of history) {
      if (!weeks.has(entry.week)) weeks.set(entry.week, element("ul", undefined, "guild-list"))
      weeks.get(entry.week).append(element("li", entry.name + "　" + format.format(entry.points)))
    }
    for (const [week, list] of weeks) weekly.append(element("h3", week + " 起"), list)
    if (!history.length) weekly.append(element("p", "目前沒有遊戲公會點數紀錄。"))
    content.append(roster, weekly)
  }

  login.addEventListener("submit", event => {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(login))
    login.elements.password.value = ""
    update("login", data)
  })
  logout.addEventListener("click", () => update("logout"))
  update()
}

function connectSupport() {
  const options = document.querySelector("#support-amount-options")
  const custom = document.querySelector("#support-custom-button")
  const field = document.querySelector("#support-custom-field")
  const input = document.querySelector("#support-custom-amount")
  const label = document.querySelector("#support-selected-amount")
  const status = document.querySelector("#support-status")
  const paypal = document.querySelector("#support-paypal-link")
  const checkout = "https://www.paypal.com/ncp/payment/EZ3B823665D82"
  const minimum = 50
  let preset = minimum
  const presets = [50, 100].map(amount => {
    const element = document.createElement("button")
    element.type = "button"
    element.className = "register-button support-amount-btn"
    element.textContent = "NT$" + amount
    element.addEventListener("click", () => select(amount))
    options.insertBefore(element, custom)
    return [amount, element]
  })

  function update(showError = false) {
    const raw = input.value.trim()
    const amount = preset ?? (/^\d+$/.test(raw) ? Number(raw) : NaN)
    const valid = Number.isSafeInteger(amount) && amount >= minimum
    label.textContent = Number.isSafeInteger(amount)
      ? "贊助金額：NT$" + amount.toLocaleString("zh-TW") : "贊助金額：尚未輸入"
    if (!showError || valid) status.textContent = ""
    else if (!raw) status.textContent = "請輸入贊助金額"
    else if (!/^\d+$/.test(raw)) status.textContent = "請輸入整數金額（最低 NT$50）"
    else status.textContent = "最低贊助金額為 NT$50"
    paypal.href = valid ? checkout : "#"
    paypal.setAttribute("aria-disabled", String(!valid))
    paypal.classList.toggle("is-disabled", !valid)
  }

  function select(amount) {
    preset = amount
    for (const [value, element] of presets) element.setAttribute("aria-pressed", String(value === amount))
    custom.setAttribute("aria-pressed", String(amount === null))
    field.hidden = amount !== null
    input.setAttribute("aria-required", String(amount === null))
    if (amount === null) input.focus()
    update()
  }

  custom.addEventListener("click", () => select(null))
  input.addEventListener("beforeinput", event => {
    if (event.inputType.startsWith("insert") && event.data && /\D/.test(event.data)) event.preventDefault()
  })
  input.addEventListener("paste", event => {
    if (!/^\d+$/.test(event.clipboardData.getData("text"))) event.preventDefault()
  })
  input.addEventListener("input", () => update(true))
  paypal.addEventListener("click", event => {
    if (paypal.getAttribute("aria-disabled") === "true") {
      event.preventDefault()
      update(true)
    }
  })
  select(minimum)
}

connectSupport()
