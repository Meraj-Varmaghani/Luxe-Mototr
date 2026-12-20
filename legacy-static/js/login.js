// ورود آزمایشی پنل مدیریت
document.addEventListener("DOMContentLoaded", function () {
  if (sessionStorage.getItem("isAdminLoggedIn") === "true") {
    window.location.href = "admin.html";
    return;
  }

  const form = document.getElementById("login-form");
  if (!form) return;

  const usernameInput = document.getElementById("username");
  const passwordInput = document.getElementById("password");
  const errorBox = document.getElementById("login-error");

  function clearError() {
    if (errorBox) {
      errorBox.style.display = "none";
      errorBox.textContent = "";
    }
  }

  if (usernameInput) usernameInput.addEventListener("input", clearError);
  if (passwordInput) passwordInput.addEventListener("input", clearError);

  form.addEventListener("submit", function (e) {
    e.preventDefault();

    const username = usernameInput ? usernameInput.value.trim() : "";
    const password = passwordInput ? passwordInput.value.trim() : "";

    if (username === "admin" && password === "admin") {
      sessionStorage.setItem("isAdminLoggedIn", "true");
      window.location.href = "admin.html";
    } else if (errorBox) {
      errorBox.textContent = "نام کاربری یا رمز عبور اشتباه است. لطفاً دوباره تلاش کنید.";
      errorBox.style.display = "block";
    }
  });
});
