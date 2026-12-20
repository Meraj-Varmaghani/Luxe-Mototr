// رفتارهای مشترک هدر، جستجو، گاراژ شخصی، مودال رزرو و فرم تماس
document.addEventListener("DOMContentLoaded", function () {
  const isInPagesFolder = window.location.pathname.includes("/pages/");

  // سیستم اعلان Toast
  const toastContainer = document.createElement("div");
  toastContainer.className = "luxe-toast-container";
  toastContainer.setAttribute("aria-live", "polite");
  document.body.appendChild(toastContainer);

  window.showLuxeToast = function (message, type) {
    const toast = document.createElement("div");
    toast.className = "luxe-toast " + (type === "error" ? "error" : "success");
    toast.textContent = message;
    toastContainer.appendChild(toast);

    requestAnimationFrame(function () {
      toast.classList.add("visible");
    });

    setTimeout(function () {
      toast.classList.remove("visible");
      setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 300);
    }, 3200);
  };

  // تبدیل دکمه ورود به داشبورد در صورت لاگین بودن ادمین
  const navLoginBtn = document.querySelector(".actions .nav-btn");
  if (navLoginBtn && sessionStorage.getItem("isAdminLoggedIn") === "true") {
    navLoginBtn.textContent = "داشبورد";
    navLoginBtn.href = isInPagesFolder ? "admin.html" : "pages/admin.html";
  }

  // گاراژ شخصی در هدر
  const actionsContainer = document.querySelector(".navbar .actions");
  let garageCountEl = null;

  function getValidSavedCars() {
    if (typeof getCarsData !== "function" || typeof getSavedSlugs !== "function") return [];
    const cars = getCarsData();
    const slugs = getSavedSlugs();
    return slugs
      .map(function (slug) {
        return cars.find(function (c) {
          return c.slug === slug;
        });
      })
      .filter(Boolean);
  }

  window.refreshGarageBadge = function () {
    const savedCars = getValidSavedCars();
    if (garageCountEl) {
      garageCountEl.textContent =
        typeof toPersianDigits === "function"
          ? toPersianDigits(savedCars.length)
          : String(savedCars.length);
      garageCountEl.style.display = savedCars.length > 0 ? "inline-flex" : "none";
    }
  };

  let drawerBackdrop = null;
  let drawerEl = null;
  let drawerList = null;
  let drawerTotalEl = null;

  function renderGarageDrawer() {
    if (!drawerList) return;
    const savedCars = getValidSavedCars();
    drawerList.innerHTML = "";

    if (savedCars.length === 0) {
      const empty = document.createElement("div");
      empty.className = "drawer-empty";
      empty.textContent =
        "گاراژ شخصی شما خالی است. برای مقایسه یا رزرو سریع، روی آیکون قلب هر خودرو کلیک کنید.";
      drawerList.appendChild(empty);
      if (drawerTotalEl) drawerTotalEl.textContent = "۰ دلار";
      return;
    }

    let totalValue = 0;
    savedCars.forEach(function (car) {
      const effectivePrice =
        typeof getEffectiveCarPrice === "function" ? getEffectiveCarPrice(car) : car.price;
      totalValue += effectivePrice;

      const item = document.createElement("div");
      item.className = "garage-item";

      const img = document.createElement("img");
      img.src = resolveCarImagePath(car.image, isInPagesFolder);
      img.alt = car.name;
      item.appendChild(img);

      const meta = document.createElement("div");
      meta.className = "garage-item-meta";

      const title = document.createElement("a");
      title.className = "garage-item-title";
      title.href =
        (isInPagesFolder ? "car-details.html" : "pages/car-details.html") +
        "?car=" +
        encodeURIComponent(car.slug);
      title.textContent = car.name;
      meta.appendChild(title);

      const price = document.createElement("p");
      price.className = "garage-item-price";
      price.textContent = formatCarPrice(effectivePrice);
      meta.appendChild(price);

      const itemActions = document.createElement("div");
      itemActions.className = "garage-item-actions";

      const reserveBtn = document.createElement("button");
      reserveBtn.type = "button";
      reserveBtn.className = "garage-reserve-btn";
      reserveBtn.textContent = "رزرو";
      reserveBtn.addEventListener("click", function () {
        closeGarageDrawer();
        if (typeof window.openBookingModal === "function") {
          window.openBookingModal(car.slug, "reserve");
        }
      });

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "garage-remove-btn";
      removeBtn.textContent = "حذف";
      removeBtn.addEventListener("click", function () {
        toggleSavedSlug(car.slug);
        window.refreshGarageBadge();
        renderGarageDrawer();
        document.dispatchEvent(new CustomEvent("luxe:garage-updated"));
        window.showLuxeToast(car.name + " از گاراژ شما حذف شد.");
      });

      itemActions.appendChild(reserveBtn);
      itemActions.appendChild(removeBtn);
      meta.appendChild(itemActions);
      item.appendChild(meta);
      drawerList.appendChild(item);
    });

    if (drawerTotalEl) {
      drawerTotalEl.textContent = formatCarPrice(totalValue);
    }
  }

  function openGarageDrawer() {
    renderGarageDrawer();
    if (drawerBackdrop) drawerBackdrop.classList.add("open");
    if (drawerEl) drawerEl.classList.add("open");
  }

  function closeGarageDrawer() {
    if (drawerBackdrop) drawerBackdrop.classList.remove("open");
    if (drawerEl) drawerEl.classList.remove("open");
  }

  if (actionsContainer && typeof getSavedSlugs === "function" && navLoginBtn) {
    const garageBtn = document.createElement("button");
    garageBtn.type = "button";
    garageBtn.id = "garage-btn";
    garageBtn.className = "garage-nav-btn";
    garageBtn.setAttribute("aria-label", "باز کردن گاراژ شخصی");
    garageBtn.appendChild(document.createTextNode("گاراژ"));

    garageCountEl = document.createElement("span");
    garageCountEl.className = "garage-badge";
    garageCountEl.textContent = "۰";
    garageBtn.appendChild(garageCountEl);

    actionsContainer.insertBefore(garageBtn, navLoginBtn);
    window.refreshGarageBadge();

    drawerBackdrop = document.createElement("div");
    drawerBackdrop.className = "luxe-backdrop";
    document.body.appendChild(drawerBackdrop);

    drawerEl = document.createElement("aside");
    drawerEl.className = "garage-drawer";
    drawerEl.setAttribute("aria-label", "گاراژ شخصی");

    const drawerHeader = document.createElement("div");
    drawerHeader.className = "drawer-header";
    const drawerTitle = document.createElement("h2");
    drawerTitle.textContent = "گاراژ شخصی";
    const drawerClose = document.createElement("button");
    drawerClose.type = "button";
    drawerClose.className = "modal-close-btn";
    drawerClose.textContent = "×";
    drawerClose.setAttribute("aria-label", "بستن گاراژ");
    drawerHeader.appendChild(drawerTitle);
    drawerHeader.appendChild(drawerClose);

    drawerList = document.createElement("div");
    drawerList.className = "drawer-body";

    const drawerFooter = document.createElement("div");
    drawerFooter.className = "drawer-footer";
    const totalRow = document.createElement("div");
    totalRow.className = "drawer-total-row";
    const totalLabel = document.createElement("span");
    totalLabel.textContent = "ارزش کل گاراژ";
    drawerTotalEl = document.createElement("strong");
    drawerTotalEl.textContent = "۰ دلار";
    totalRow.appendChild(totalLabel);
    totalRow.appendChild(drawerTotalEl);

    const browseAllLink = document.createElement("a");
    browseAllLink.className = "drawer-browse-btn";
    browseAllLink.href = isInPagesFolder ? "cars.html" : "pages/cars.html";
    browseAllLink.textContent = "مشاهده کل کلکسیون";

    drawerFooter.appendChild(totalRow);
    drawerFooter.appendChild(browseAllLink);

    drawerEl.appendChild(drawerHeader);
    drawerEl.appendChild(drawerList);
    drawerEl.appendChild(drawerFooter);
    document.body.appendChild(drawerEl);

    garageBtn.addEventListener("click", openGarageDrawer);
    drawerClose.addEventListener("click", closeGarageDrawer);
    drawerBackdrop.addEventListener("click", closeGarageDrawer);
  }

  // مودال سریع رزرو و تست درایو
  let bookingOverlay = null;
  if (typeof getCarsData === "function" && typeof addReservation === "function") {
    bookingOverlay = document.createElement("div");
    bookingOverlay.className = "luxe-modal-overlay";
    bookingOverlay.id = "booking-modal-overlay";

    bookingOverlay.innerHTML =
      '<div class="luxe-modal" role="dialog" aria-modal="true" aria-labelledby="booking-modal-title">' +
      '  <div class="luxe-modal-header">' +
      "    <div>" +
      '      <p class="modal-eyebrow">سرویس ویژه مشتریان</p>' +
      '      <h2 id="booking-modal-title">رزرو خودرو</h2>' +
      "    </div>" +
      '    <button type="button" class="modal-close-btn" id="booking-close-btn" aria-label="بستن پنجره">×</button>' +
      "  </div>" +
      '  <div class="booking-mode-tabs">' +
      '    <button type="button" class="mode-tab active" data-mode="reserve">رزرو فوری (ودیعه ۱,۰۰۰ دلار)</button>' +
      '    <button type="button" class="mode-tab" data-mode="test-drive">رزرو تست درایو</button>' +
      "  </div>" +
      '  <div class="booking-car-summary" id="booking-car-summary"></div>' +
      '  <form id="booking-form" class="booking-form">' +
      '    <div class="form-group">' +
      '      <label for="booking-car-select">خودروی انتخابی</label>' +
      '      <select id="booking-car-select" required></select>' +
      "    </div>" +
      '    <div class="booking-grid-2">' +
      '      <div class="form-group">' +
      '        <label for="booking-name">نام و نام خانوادگی</label>' +
      '        <input type="text" id="booking-name" placeholder="مثلاً علی رضایی" required />' +
      "      </div>" +
      '      <div class="form-group">' +
      '        <label for="booking-contact">شماره تماس یا ایمیل</label>' +
      '        <input type="text" id="booking-contact" placeholder="09120000000 یا email@mail.com" required />' +
      "      </div>" +
      "    </div>" +
      '    <div class="booking-grid-2">' +
      '      <div class="form-group">' +
      '        <label for="booking-date" id="booking-date-label">تاریخ ترجیحی تحویل</label>' +
      '        <input type="date" id="booking-date" required />' +
      "      </div>" +
      '      <div class="form-group">' +
      '        <label for="booking-delivery">روش تحویل</label>' +
      '        <select id="booking-delivery">' +
      '          <option value="تحویل VIP در نمایشگاه">تحویل VIP در نمایشگاه</option>' +
      '          <option value="ارسال با خودروبر مسقف">ارسال با خودروبر مسقف به محل شما</option>' +
      "        </select>" +
      "      </div>" +
      "    </div>" +
      '    <p id="booking-status" class="form-status" aria-live="polite"></p>' +
      '    <button type="submit" class="booking-submit-btn" id="booking-submit-btn">تایید رزرو</button>' +
      "  </form>" +
      "</div>";

    document.body.appendChild(bookingOverlay);

    const closeBtn = document.getElementById("booking-close-btn");
    const modeTabs = bookingOverlay.querySelectorAll(".mode-tab");
    const carSelect = document.getElementById("booking-car-select");
    const summaryBox = document.getElementById("booking-car-summary");
    const dateInput = document.getElementById("booking-date");
    const dateLabel = document.getElementById("booking-date-label");
    const deliverySelect = document.getElementById("booking-delivery");
    const submitBtn = document.getElementById("booking-submit-btn");
    const bookingForm = document.getElementById("booking-form");
    const bookingStatus = document.getElementById("booking-status");
    const titleEl = document.getElementById("booking-modal-title");

    let currentMode = "reserve";

    function setMinDateToday() {
      if (!dateInput) return;
      const today = new Date().toISOString().split("T")[0];
      dateInput.min = today;
      if (!dateInput.value) dateInput.value = today;
    }

    function populateCarSelect(selectedSlug) {
      const cars = getCarsData();
      carSelect.innerHTML = "";
      cars.forEach(function (car) {
        const opt = document.createElement("option");
        opt.value = car.slug;
        opt.textContent = car.name + " — " + formatCarPrice(getEffectiveCarPrice(car));
        carSelect.appendChild(opt);
      });
      if (selectedSlug) {
        carSelect.value = selectedSlug;
      }
      renderSelectedSummary();
    }

    function renderSelectedSummary() {
      const cars = getCarsData();
      const car =
        cars.find(function (c) {
          return c.slug === carSelect.value;
        }) || cars[0];
      summaryBox.innerHTML = "";
      if (!car) return;

      const img = document.createElement("img");
      img.src = resolveCarImagePath(car.image, isInPagesFolder);
      img.alt = car.name;
      summaryBox.appendChild(img);

      const info = document.createElement("div");
      const nameEl = document.createElement("strong");
      nameEl.textContent = car.name;
      const priceEl = document.createElement("span");
      const finalPrice = getEffectiveCarPrice(car);
      priceEl.textContent =
        formatCarPrice(finalPrice) +
        (currentMode === "reserve"
          ? " • ودیعه ۱,۰۰۰ دلار قابل استرداد"
          : " • تست درایو خصوصی ۴۵ دقیقه‌ای");
      info.appendChild(nameEl);
      info.appendChild(priceEl);
      summaryBox.appendChild(info);
    }

    function updateModeUI(mode) {
      currentMode = mode === "test-drive" ? "test-drive" : "reserve";
      modeTabs.forEach(function (tab) {
        tab.classList.toggle("active", tab.dataset.mode === currentMode);
      });
      if (currentMode === "reserve") {
        titleEl.textContent = "رزرو خودرو";
        dateLabel.textContent = "تاریخ ترجیحی تحویل";
        submitBtn.textContent = "ثبت رزرو با ودیعه ۱,۰۰۰ دلاری";
      } else {
        titleEl.textContent = "رزرو تست درایو خصوصی";
        dateLabel.textContent = "تاریخ تست درایو";
        submitBtn.textContent = "ثبت زمان تست درایو";
      }
      renderSelectedSummary();
    }

    window.openBookingModal = function (carSlug, mode) {
      setMinDateToday();
      bookingStatus.className = "form-status";
      bookingStatus.textContent = "";
      populateCarSelect(carSlug);
      updateModeUI(mode || "reserve");
      bookingOverlay.classList.add("open");
    };

    function closeBookingModal() {
      bookingOverlay.classList.remove("open");
    }

    modeTabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        updateModeUI(tab.dataset.mode);
      });
    });

    carSelect.addEventListener("change", renderSelectedSummary);
    closeBtn.addEventListener("click", closeBookingModal);
    bookingOverlay.addEventListener("click", function (e) {
      if (e.target === bookingOverlay) closeBookingModal();
    });

    bookingForm.addEventListener("submit", function (e) {
      e.preventDefault();
      const customerName = document.getElementById("booking-name").value.trim();
      const customerContact = document.getElementById("booking-contact").value.trim();
      const preferredDate = dateInput.value;
      const fulfillment = deliverySelect.value;

      if (!customerName || !customerContact || !preferredDate) {
        bookingStatus.textContent = "لطفاً تمام فیلدهای ضروری را تکمیل کنید.";
        bookingStatus.className = "form-status error";
        return;
      }

      const cars = getCarsData();
      const car = cars.find(function (c) {
        return c.slug === carSelect.value;
      });
      const carName = car ? car.name : "خودرو";
      const price = car ? getEffectiveCarPrice(car) : 0;

      const record = addReservation({
        type: currentMode === "reserve" ? "رزرو خرید" : "تست درایو",
        carSlug: car ? car.slug : "",
        carName: carName,
        price: price,
        customerName: customerName,
        customerContact: customerContact,
        preferredDate: preferredDate,
        fulfillment: fulfillment,
      });

      bookingStatus.textContent =
        "درخواست شما با کد پیگیری " +
        record.id +
        " برای خودروی " +
        carName +
        " در تاریخ " +
        preferredDate +
        " ثبت شد. کارشناسان ما به‌زودی با شما تماس می‌گیرند.";
      bookingStatus.className = "form-status success";
      window.showLuxeToast("رزرو شما ثبت شد (" + record.id + ")");
      bookingForm.reset();
      setMinDateToday();
      populateCarSelect(car ? car.slug : "");
    });
  }

  // دکمه رزرو بازدید خصوصی در Hero
  const heroBookingBtn = document.getElementById("hero-booking-btn");
  if (heroBookingBtn) {
    heroBookingBtn.addEventListener("click", function () {
      if (typeof window.openBookingModal === "function") {
        window.openBookingModal("", "test-drive");
      }
    });
  }

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      closeGarageDrawer();
      if (bookingOverlay) bookingOverlay.classList.remove("open");
    }
  });

  // جستجوی نوار بالا
  const searchBtn = document.getElementById("search-btn");
  const searchBox = document.getElementById("search-box");

  if (searchBtn && searchBox) {
    const searchInput = searchBox.querySelector("input");

    function navigateSearch() {
      const query = searchInput ? searchInput.value.trim() : "";
      const target = isInPagesFolder ? "cars.html" : "pages/cars.html";
      window.location.href = target + (query ? "?search=" + encodeURIComponent(query) : "");
    }

    const params = new URLSearchParams(window.location.search);
    const existingSearch = params.get("search");
    if (existingSearch && searchInput) {
      searchInput.value = existingSearch;
      searchBox.classList.add("active");
    }

    searchBtn.addEventListener("click", function () {
      const isActive = searchBox.classList.contains("active");
      const query = searchInput ? searchInput.value.trim() : "";

      if (isActive && query) {
        navigateSearch();
        return;
      }

      searchBox.classList.toggle("active");
      if (searchBox.classList.contains("active") && searchInput) {
        searchInput.focus();
      }
    });

    if (searchInput) {
      searchInput.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
          e.preventDefault();
          navigateSearch();
        } else if (e.key === "Escape") {
          searchBox.classList.remove("active");
          searchInput.blur();
        }
      });
    }

    document.addEventListener("click", function (e) {
      if (
        searchBox.classList.contains("active") &&
        !e.target.closest(".actions") &&
        searchInput &&
        !searchInput.value.trim()
      ) {
        searchBox.classList.remove("active");
      }
    });
  }

  // فرم تماس با ما
  const contactForm = document.getElementById("contact-form");
  if (contactForm) {
    const nameInput = document.getElementById("name");
    const emailInput = document.getElementById("email");
    const phoneInput = document.getElementById("phone");
    const messageInput = document.getElementById("message");
    const statusBox = document.getElementById("contact-status");

    const params = new URLSearchParams(window.location.search);
    const carParam = params.get("car");
    if (carParam && messageInput && !messageInput.value.trim()) {
      messageInput.value = "سلام، مایل به دریافت اطلاعات بیشتر درباره خودروی " + carParam + " هستم.";
    }

    contactForm.addEventListener("submit", function (e) {
      e.preventDefault();

      const name = nameInput ? nameInput.value.trim() : "";
      const email = emailInput ? emailInput.value.trim() : "";
      const message = messageInput ? messageInput.value.trim() : "";

      if (!name || !email || !message) {
        if (statusBox) {
          statusBox.textContent = "لطفاً نام، ایمیل و متن پیام خود را وارد کنید.";
          statusBox.className = "form-status error";
        }
        return;
      }

      if (statusBox) {
        statusBox.textContent =
          "ممنون، " + name + "! پیام شما با موفقیت ثبت شد. تیم پشتیبانی ما به‌زودی با شما تماس می‌گیرد.";
        statusBox.className = "form-status success";
      }

      if (typeof window.showLuxeToast === "function") {
        window.showLuxeToast("پیام شما ارسال شد.");
      }

      contactForm.reset();
      if (phoneInput) phoneInput.value = "";
    });
  }
});
