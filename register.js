"use strict"

const form = document.querySelector("#register")
const password = document.querySelector("#password")
const confirmation = document.querySelector("#confirmation")
const visibility = document.querySelector("#show-password")
const submit = document.querySelector("#submit")
const feedback = document.querySelector("#feedback")
const endpointConfig = document.querySelector('meta[name="registration-endpoint"]').content.trim()
function getRegistrationUrl() {
  if (!endpointConfig) return ""
  try {
    const endpoint = new URL(endpointConfig, document.baseURI)
    if (endpoint.protocol === "https:" ||
        (endpoint.protocol === "http:" && ["localhost", "127.0.0.1"].includes(endpoint.hostname))) {
      return endpoint.href
    }
  } catch {
    // Leave the site in preview if its endpoint is misconfigured.
  }
  return ""
}

const registrationUrl = getRegistrationUrl()

if (registrationUrl) {
  document.querySelector(".status-display").classList.add("is-online")
  document.querySelector("#service-status").textContent = "開放帳號註冊"
}

visibility.addEventListener("click", () => {
  const show = password.type === "password"
  password.type = show ? "text" : "password"
  confirmation.type = password.type
  visibility.textContent = show ? "隱藏" : "顯示"
  visibility.setAttribute("aria-pressed", String(show))
})

function checkConfirmation() {
  confirmation.setCustomValidity(confirmation.value && confirmation.value !== password.value ? "兩次密碼不一致。" : "")
}

form.addEventListener("input", checkConfirmation)

function announce(message, state) {
  feedback.textContent = message
  feedback.dataset.state = state
}

form.addEventListener("submit", async (event) => {
  event.preventDefault()
  checkConfirmation()
  if (!form.reportValidity()) return

  if (!registrationUrl) {
    announce("欄位檢查通過。此為本機預覽，沒有送出或建立帳號。", "info")
    password.value = ""
    confirmation.value = ""
    checkConfirmation()
    return
  }

  submit.disabled = true
  form.setAttribute("aria-busy", "true")
  announce("正在建立帳號…", "info")
  try {
    const response = await fetch(registrationUrl, {
      method: "POST",
      body: new URLSearchParams(new FormData(form)),
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    })
    const result = (await response.text()).trim()
    if (response.ok && result === "registered") {
      form.reset()
      announce("帳號已建立，可以開啟 Launcher 登入。", "success")
    } else if (response.status === 409 || (response.ok && result === "1")) {
      announce("這組帳號已有人使用，請換一個帳號。", "error")
    } else if (response.status === 429) {
      announce("註冊請求過於頻繁，請稍後再試。", "error")
    } else {
      announce("暫時無法建立帳號，請稍後再試。", "error")
    }
  } catch {
    announce("無法連線到註冊服務，請稍後再試。", "error")
  } finally {
    submit.disabled = false
    form.removeAttribute("aria-busy")
  }
})

submit.disabled = false
