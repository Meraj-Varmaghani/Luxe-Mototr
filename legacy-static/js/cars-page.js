// رندر کارت‌های خودرو با گاراژ شخصی، مشخصات فنی، مرتب‌سازی و فیلترها
document.addEventListener("DOMContentLoaded", function () {
  const isInPagesFolder = window.location.pathname.includes("/pages/");
  const allCars = typeof getCarsData === "function" ? getCarsData() : [];

  function estimateMonthly(price) {
    const down = price * 0.2;
    const principal = price - down;
    const monthlyRate = 0.059 / 12;
    const months = 60;
    const payment =
      (principal * (monthlyRate * Math.pow(1 + monthlyRate, months))) /
      (Math.pow(1 + monthlyRate, months) - 1);
    return Math.round(payment);
  }

  function syncSaveButtons() {
    if (typeof getSavedSlugs !== "function") return;
    const saved = getSavedSlugs();
    document.querySelectorAll(".save-card-btn").forEach(function (btn) {
      const isSaved = saved.indexOf(btn.dataset.slug) >= 0;
      btn.classList.toggle("saved", isSaved);
      btn.textContent = isSaved ? "♥" : "♡";
      btn.setAttribute("aria-pressed", isSaved ? "true" : "false");
      btn.title = isSaved ? "حذف از گاراژ شخصی" : "ذخیره در گاراژ شخصی";
    });
  }

  function buildCarCard(car, includeType) {
    const detailsUrl =
      (isInPagesFolder ? "car-details.html" : "pages/car-details.html") +
      "?car=" +
      encodeURIComponent(car.slug);
    const effectivePrice =
      typeof getEffectiveCarPrice === "function" ? getEffectiveCarPrice(car) : Number(car.price) || 0;

    const wrapper = document.createElement("article");
    wrapper.className = "car-card-item";
    wrapper.dataset.brand = (car.brand || "").toLowerCase();
    wrapper.dataset.type = (car.type || "").toLowerCase();
    wrapper.dataset.price = String(effectivePrice);
    wrapper.dataset.name = car.name || "";

    const card = document.createElement("div");
    card.className = "car-card";

    const imageWrap = document.createElement("div");
    imageWrap.className = "car-image";

    const imgLink = document.createElement("a");
    imgLink.className = "car-image-link";
    imgLink.href = detailsUrl;

    const img = document.createElement("img");
    img.src = resolveCarImagePath(car.image, isInPagesFolder);
    img.alt = car.name || "خودرو لوکس";
    imgLink.appendChild(img);
    imageWrap.appendChild(imgLink);

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "save-card-btn";
    saveBtn.dataset.slug = car.slug;
    saveBtn.setAttribute("aria-label", "ذخیره " + car.name + " در گاراژ");
    saveBtn.addEventListener("click", function () {
      if (typeof toggleSavedSlug !== "function") return;
      const result = toggleSavedSlug(car.slug);
      syncSaveButtons();
      if (typeof window.refreshGarageBadge === "function") window.refreshGarageBadge();
      if (typeof window.showLuxeToast === "function") {
        window.showLuxeToast(
          result.added ? car.name + " در گاراژ شما ذخیره شد." : car.name + " از گاراژ حذف شد."
        );
      }
    });
    imageWrap.appendChild(saveBtn);

    if (Number(car.discount) > 0) {
      const badge = document.createElement("span");
      badge.className = "card-badge";
      const pct = typeof toPersianDigits === "function" ? toPersianDigits(car.discount) : car.discount;
      badge.textContent = pct + "٪ تخفیف";
      imageWrap.appendChild(badge);
    }

    card.appendChild(imageWrap);

    const titleLink = document.createElement("a");
    titleLink.className = "car-title-link";
    titleLink.href = detailsUrl;
    const title = document.createElement("h3");
    title.textContent = car.name;
    titleLink.appendChild(title);
    card.appendChild(titleLink);

    if (includeType) {
      const typeEl = document.createElement("p");
      typeEl.className = "car-type-label";
      const brandLabel = car.brand ? car.brand.toUpperCase() : "LUXE";
      const typeLabel = typeof getTypeLabelFa === "function" ? getTypeLabelFa(car.type) : car.type;
      typeEl.textContent = brandLabel + " • " + typeLabel;
      card.appendChild(typeEl);
    }

    if (car.specs) {
      const chips = document.createElement("div");
      chips.className = "card-spec-chips";
      const keys = ["قدرت موتور", "شتاب ۰ تا ۱۰۰"];
      keys.forEach(function (k) {
        if (car.specs[k]) {
          const chip = document.createElement("span");
          chip.className = "spec-chip";
          chip.textContent = car.specs[k];
          chips.appendChild(chip);
        }
      });
      if (chips.childNodes.length > 0) {
        card.appendChild(chips);
      }
    }

    const priceRow = document.createElement("div");
    priceRow.className = "card-price-row";

    const priceEl = document.createElement("p");
    priceEl.className = "price";
    if (Number(car.discount) > 0) {
      priceEl.textContent = formatCarPrice(effectivePrice) + " ";
      const oldPrice = document.createElement("span");
      oldPrice.className = "old-price";
      oldPrice.textContent = formatCarPrice(car.price);
      priceEl.appendChild(oldPrice);
    } else {
      priceEl.textContent = formatCarPrice(car.price);
    }
    priceRow.appendChild(priceEl);

    const monthlyEl = document.createElement("span");
    monthlyEl.className = "monthly-hint";
    monthlyEl.textContent = "قسط حدود " + formatCarPrice(estimateMonthly(effectivePrice)) + " / ماه";
    priceRow.appendChild(monthlyEl);

    card.appendChild(priceRow);

    const btnRow = document.createElement("div");
    btnRow.className = "card-actions-row";

    const detailsBtn = document.createElement("a");
    detailsBtn.className = "details-btn";
    detailsBtn.href = detailsUrl;
    detailsBtn.textContent = "مشاهده جزئیات";

    const reserveBtn = document.createElement("button");
    reserveBtn.type = "button";
    reserveBtn.className = "quick-reserve-btn";
    reserveBtn.textContent = "رزرو";
    reserveBtn.addEventListener("click", function () {
      if (typeof window.openBookingModal === "function") {
        window.openBookingModal(car.slug, "reserve");
      } else {
        window.location.href = detailsUrl;
      }
    });

    btnRow.appendChild(detailsBtn);
    btnRow.appendChild(reserveBtn);
    card.appendChild(btnRow);

    wrapper.appendChild(card);
    return wrapper;
  }

  const featuredGrid = document.querySelector(".featured-grid");
  if (featuredGrid && allCars.length > 0) {
    featuredGrid.innerHTML = "";
    allCars
      .filter(function (c) {
        return c.featured !== false;
      })
      .slice(0, 3)
      .forEach(function (car) {
        featuredGrid.appendChild(buildCarCard(car, false));
      });
  }

  const grid = document.querySelector(".cars-grid");
  if (!grid) {
    syncSaveButtons();
    return;
  }

  function renderInventoryGrid(carsList) {
    grid.innerHTML = "";
    carsList.forEach(function (car) {
      grid.appendChild(buildCarCard(car, true));
    });
    syncSaveButtons();
  }

  const brandSelect = document.getElementById("brand");
  const typeSelect = document.getElementById("type");
  const priceInput = document.getElementById("price");
  const sortSelect = document.getElementById("sort-by");
  const searchFilterInput = document.getElementById("filter-search");
  const resetBtn = document.getElementById("reset-filters-btn");
  const emptyState = document.getElementById("no-cars-message");
  const params = new URLSearchParams(window.location.search);
  const urlSearchTerm = (params.get("search") || "").trim();

  if (searchFilterInput && urlSearchTerm) {
    searchFilterInput.value = urlSearchTerm;
  }

  if (brandSelect && allCars.length > 0) {
    const knownBrands = new Set(["bmw", "mercedes", "ferrari", "porsche"]);
    allCars.forEach(function (car) {
      if (car.brand) knownBrands.add(car.brand.toLowerCase());
    });

    const currentValue = brandSelect.value;
    brandSelect.innerHTML = '<option value="">همه برندها</option>';
    Array.from(knownBrands)
      .sort()
      .forEach(function (brand) {
        const opt = document.createElement("option");
        opt.value = brand;
        opt.textContent =
          brand.toUpperCase() === "BMW" ? "BMW" : brand.charAt(0).toUpperCase() + brand.slice(1);
        brandSelect.appendChild(opt);
      });
    brandSelect.value = currentValue;
  }

  function applyFiltersAndSort() {
    const brand = brandSelect ? brandSelect.value.toLowerCase() : "";
    const type = typeSelect ? typeSelect.value.toLowerCase() : "";
    const maxPrice = priceInput ? parseFloat(priceInput.value) : NaN;
    const sortBy = sortSelect ? sortSelect.value : "featured";
    const term = searchFilterInput
      ? searchFilterInput.value.trim().toLowerCase()
      : urlSearchTerm.toLowerCase();

    const filtered = allCars.filter(function (car) {
      const carBrand = (car.brand || "").toLowerCase();
      const carType = (car.type || "").toLowerCase();
      const carName = (car.name || "").toLowerCase();
      const effectivePrice =
        typeof getEffectiveCarPrice === "function" ? getEffectiveCarPrice(car) : Number(car.price);

      if (brand && carBrand !== brand) return false;
      if (type && carType !== type) return false;
      if (!isNaN(maxPrice) && maxPrice > 0 && effectivePrice > maxPrice) return false;
      if (term && !carName.includes(term) && !carBrand.includes(term) && !carType.includes(term)) {
        return false;
      }
      return true;
    });

    if (sortBy === "price-asc") {
      filtered.sort(function (a, b) {
        return getEffectiveCarPrice(a) - getEffectiveCarPrice(b);
      });
    } else if (sortBy === "price-desc") {
      filtered.sort(function (a, b) {
        return getEffectiveCarPrice(b) - getEffectiveCarPrice(a);
      });
    }

    renderInventoryGrid(filtered);

    if (emptyState) {
      emptyState.style.display = filtered.length === 0 ? "block" : "none";
    }
  }

  if (brandSelect) brandSelect.addEventListener("change", applyFiltersAndSort);
  if (typeSelect) typeSelect.addEventListener("change", applyFiltersAndSort);
  if (priceInput) priceInput.addEventListener("input", applyFiltersAndSort);
  if (sortSelect) sortSelect.addEventListener("change", applyFiltersAndSort);
  if (searchFilterInput) searchFilterInput.addEventListener("input", applyFiltersAndSort);

  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      if (brandSelect) brandSelect.value = "";
      if (typeSelect) typeSelect.value = "";
      if (priceInput) priceInput.value = "";
      if (sortSelect) sortSelect.value = "featured";
      if (searchFilterInput) searchFilterInput.value = "";
      if (window.location.search.includes("search=")) {
        window.history.replaceState({}, "", window.location.pathname);
      }
      applyFiltersAndSort();
    });
  }

  document.addEventListener("luxe:garage-updated", syncSaveButtons);
  applyFiltersAndSort();
});
