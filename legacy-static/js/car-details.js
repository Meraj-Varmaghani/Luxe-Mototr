// نمایش جزئیات خودرو، ماشین‌حساب اقساط، گاراژ و دکمه‌های رزرو
document.addEventListener("DOMContentLoaded", function () {
  const infoBox = document.querySelector(".car-info");
  if (!infoBox) return;

  const allCars = typeof getCarsData === "function" ? getCarsData() : carsData;
  const params = new URLSearchParams(window.location.search);
  const slug = params.get("car") || (allCars[0] ? allCars[0].slug : "bmw-m4");
  const car =
    allCars.find(function (c) {
      return c.slug === slug;
    }) || allCars[0];

  if (!car) return;

  const effectivePrice =
    typeof getEffectiveCarPrice === "function" ? getEffectiveCarPrice(car) : Number(car.price) || 0;

  const imageEl = document.getElementById("car-image");
  if (imageEl) {
    imageEl.src = resolveCarImagePath(car.image, true);
    imageEl.alt = car.name;
  }

  const nameEl = document.getElementById("car-name");
  if (nameEl) nameEl.textContent = car.name;

  const typeEl = document.getElementById("car-type");
  if (typeEl) {
    const typeText = typeof getTypeLabelFa === "function" ? getTypeLabelFa(car.type) : car.type;
    const brandText = car.brand ? car.brand.toUpperCase() + " • " : "";
    typeEl.textContent = brandText + typeText;
  }

  const priceEl = document.getElementById("car-price");
  if (priceEl) {
    priceEl.innerHTML = "";
    if (Number(car.discount) > 0) {
      priceEl.appendChild(document.createTextNode(formatCarPrice(effectivePrice) + " "));

      const oldSpan = document.createElement("span");
      oldSpan.className = "old-price";
      oldSpan.textContent = formatCarPrice(car.price);
      priceEl.appendChild(oldSpan);

      const tagSpan = document.createElement("span");
      tagSpan.className = "discount-tag";
      const pct = typeof toPersianDigits === "function" ? toPersianDigits(car.discount) : car.discount;
      tagSpan.textContent = pct + "٪ تخفیف";
      priceEl.appendChild(tagSpan);
    } else {
      priceEl.textContent = formatCarPrice(car.price);
    }
  }

  const descEl = document.getElementById("car-description");
  if (descEl) descEl.textContent = car.description || "خودروی لوکس با عملکرد و کیفیت بی‌نظیر.";

  const contactBtn = document.querySelector(".car-info-contact-btn");
  if (contactBtn) {
    contactBtn.href = "contact.html?car=" + encodeURIComponent(car.name);
  }

  const reserveBtn = document.getElementById("reserve-now-btn");
  const testDriveBtn = document.getElementById("test-drive-btn");
  if (reserveBtn) {
    reserveBtn.addEventListener("click", function () {
      if (typeof window.openBookingModal === "function") {
        window.openBookingModal(car.slug, "reserve");
      }
    });
  }
  if (testDriveBtn) {
    testDriveBtn.addEventListener("click", function () {
      if (typeof window.openBookingModal === "function") {
        window.openBookingModal(car.slug, "test-drive");
      }
    });
  }

  const saveCarBtn = document.getElementById("save-car-btn");
  function updateSaveButtonLabel() {
    if (!saveCarBtn || typeof getSavedSlugs !== "function") return;
    const isSaved = getSavedSlugs().indexOf(car.slug) >= 0;
    saveCarBtn.classList.toggle("saved", isSaved);
    saveCarBtn.textContent = isSaved ? "♥ ذخیره شده در گاراژ" : "♡ ذخیره در گاراژ";
  }

  if (saveCarBtn) {
    updateSaveButtonLabel();
    saveCarBtn.addEventListener("click", function () {
      if (typeof toggleSavedSlug !== "function") return;
      const result = toggleSavedSlug(car.slug);
      updateSaveButtonLabel();
      if (typeof window.refreshGarageBadge === "function") window.refreshGarageBadge();
      if (typeof window.showLuxeToast === "function") {
        window.showLuxeToast(
          result.added ? car.name + " در گاراژ شما ذخیره شد." : car.name + " از گاراژ حذف شد."
        );
      }
    });
    document.addEventListener("luxe:garage-updated", updateSaveButtonLabel);
  }

  // ماشین‌حساب اقساط
  const downInput = document.getElementById("down-payment");
  const downLabel = document.getElementById("down-payment-label");
  const termSelect = document.getElementById("loan-term");
  const monthlyEstimateEl = document.getElementById("monthly-estimate");
  const financedAmountEl = document.getElementById("financed-amount");

  function updateFinancing() {
    if (!downInput || !termSelect || !monthlyEstimateEl) return;
    const downPercent = parseFloat(downInput.value) || 20;
    const months = parseInt(termSelect.value, 10) || 60;
    const downCash = Math.round(effectivePrice * (downPercent / 100));
    const principal = Math.max(0, effectivePrice - downCash);
    const monthlyRate = 0.059 / 12;
    const monthly =
      principal === 0
        ? 0
        : (principal * (monthlyRate * Math.pow(1 + monthlyRate, months))) /
          (Math.pow(1 + monthlyRate, months) - 1);

    if (downLabel) {
      const pctText =
        typeof toPersianDigits === "function" ? toPersianDigits(downPercent) : String(downPercent);
      downLabel.textContent = pctText + "٪ (" + formatCarPrice(downCash) + ")";
    }
    if (financedAmountEl) {
      financedAmountEl.textContent = formatCarPrice(principal);
    }
    monthlyEstimateEl.textContent = formatCarPrice(Math.round(monthly)) + " / ماه";
  }

  if (downInput) downInput.addEventListener("input", updateFinancing);
  if (termSelect) termSelect.addEventListener("change", updateFinancing);
  updateFinancing();

  const specsBox = document.getElementById("specs-list");
  if (specsBox) {
    specsBox.innerHTML = "";
    const specs =
      car.specs && Object.keys(car.specs).length > 0
        ? car.specs
        : {
            برند: (car.brand || "-").toUpperCase(),
            "نوع بدنه": typeof getTypeLabelFa === "function" ? getTypeLabelFa(car.type) : "-",
          };

    Object.keys(specs).forEach(function (key) {
      const row = document.createElement("div");
      row.className = "spec";

      const label = document.createElement("span");
      label.textContent = key;

      const value = document.createElement("span");
      value.textContent = specs[key];

      row.appendChild(label);
      row.appendChild(value);
      specsBox.appendChild(row);
    });
  }

  const featuresBox = document.getElementById("features-list");
  if (featuresBox) {
    featuresBox.innerHTML = "";
    const features =
      Array.isArray(car.features) && car.features.length > 0
        ? car.features
        : ["کابین چرم لوکس", "پکیج عملکرد اسپرت", "سیستم صوتی پیشرفته", "دستیار رانندگی هوشمند"];

    features.forEach(function (feature) {
      const li = document.createElement("li");
      li.textContent = feature;
      featuresBox.appendChild(li);
    });
  }

  document.title = car.name + " - لوکس موتورز";
});
