// پنل مدیریت خودروها و رزروها با ذخیره‌سازی localStorage
document.addEventListener("DOMContentLoaded", function () {
  if (sessionStorage.getItem("isAdminLoggedIn") !== "true") {
    window.location.href = "login.html";
    return;
  }

  const logoutBtn = document.getElementById("logout-btn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", function () {
      sessionStorage.removeItem("isAdminLoggedIn");
      window.location.href = "login.html";
    });
  }

  const tableBody = document.querySelector(".admin-table tbody");
  const reservationsBody = document.getElementById("reservations-tbody");
  const formHeading = document.getElementById("admin-form-heading");
  const nameInput = document.getElementById("car-name");
  const brandSelect = document.getElementById("car-brand");
  const typeSelect = document.getElementById("car-type");
  const priceInput = document.getElementById("car-price");
  const discountInput = document.getElementById("car-discount");
  const descInput = document.getElementById("car-description");
  const imageInput = document.getElementById("car-image-upload");
  const imagePreview = document.getElementById("image-preview");
  const addBtn = document.getElementById("add-car-btn");
  const cancelEditBtn = document.getElementById("cancel-edit-btn");
  const resetDemoBtn = document.getElementById("reset-demo-btn");
  const statusBox = document.getElementById("admin-form-message");

  const statTotal = document.getElementById("stat-total-cars");
  const statDiscounts = document.getElementById("stat-active-discounts");
  const statValue = document.getElementById("stat-inventory-value");
  const statBookings = document.getElementById("stat-bookings-count");

  let cars = getCarsData();
  let reservations = typeof getReservations === "function" ? getReservations() : [];
  let editingIndex = -1;
  let uploadedImageData = "";

  function showMessage(text, isError) {
    if (!statusBox) return;
    statusBox.textContent = text;
    statusBox.className = "form-status " + (isError ? "error" : "success");
  }

  function clearMessage() {
    if (!statusBox) return;
    statusBox.textContent = "";
    statusBox.className = "form-status";
  }

  function updateStats() {
    if (statTotal) {
      statTotal.textContent =
        typeof toPersianDigits === "function" ? toPersianDigits(cars.length) : String(cars.length);
    }
    if (statDiscounts) {
      const discountCount = cars.filter(function (c) {
        return Number(c.discount) > 0;
      }).length;
      statDiscounts.textContent =
        typeof toPersianDigits === "function"
          ? toPersianDigits(discountCount)
          : String(discountCount);
    }
    if (statValue) {
      const totalVal = cars.reduce(function (sum, c) {
        return sum + (Number(c.price) || 0);
      }, 0);
      statValue.textContent = formatCarPrice(totalVal);
    }
    if (statBookings) {
      statBookings.textContent =
        typeof toPersianDigits === "function"
          ? toPersianDigits(reservations.length)
          : String(reservations.length);
    }
  }

  function resetForm() {
    editingIndex = -1;
    uploadedImageData = "";
    if (nameInput) nameInput.value = "";
    if (brandSelect) brandSelect.value = "";
    if (typeSelect) typeSelect.value = "";
    if (priceInput) priceInput.value = "";
    if (discountInput) discountInput.value = "";
    if (descInput) descInput.value = "";
    if (imageInput) imageInput.value = "";
    if (imagePreview) {
      imagePreview.src = "";
      imagePreview.style.display = "none";
    }
    if (formHeading) formHeading.textContent = "افزودن خودروی جدید";
    if (addBtn) addBtn.textContent = "افزودن خودرو";
    if (cancelEditBtn) cancelEditBtn.style.display = "none";
  }

  function renderTable() {
    if (!tableBody) return;
    tableBody.innerHTML = "";

    if (cars.length === 0) {
      const emptyRow = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 6;
      td.className = "admin-empty-cell";
      td.textContent = "هیچ خودرویی در موجودی نیست. از فرم پایین خودرو اضافه کنید یا داده‌های نمونه را بازنشانی نمایید.";
      emptyRow.appendChild(td);
      tableBody.appendChild(emptyRow);
      updateStats();
      return;
    }

    cars.forEach(function (car, index) {
      const row = document.createElement("tr");

      const imgCell = document.createElement("td");
      const img = document.createElement("img");
      img.src = resolveCarImagePath(car.image, true);
      img.alt = car.name || "خودرو";
      imgCell.appendChild(img);
      row.appendChild(imgCell);

      const nameCell = document.createElement("td");
      nameCell.textContent = car.name;
      row.appendChild(nameCell);

      const typeCell = document.createElement("td");
      typeCell.textContent =
        typeof getTypeLabelFa === "function" ? getTypeLabelFa(car.type) : car.type || "-";
      row.appendChild(typeCell);

      const priceCell = document.createElement("td");
      priceCell.textContent = formatCarPrice(car.price);
      row.appendChild(priceCell);

      const discountCell = document.createElement("td");
      const tag = document.createElement("span");
      tag.className = "discount-tag";
      if (Number(car.discount) > 0) {
        const pct = typeof toPersianDigits === "function" ? toPersianDigits(car.discount) : car.discount;
        tag.textContent = pct + "٪ تخفیف";
      } else {
        tag.textContent = "بدون تخفیف";
      }
      discountCell.appendChild(tag);
      row.appendChild(discountCell);

      const actionCell = document.createElement("td");
      const actionWrap = document.createElement("div");
      actionWrap.className = "table-actions";

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn-edit";
      editBtn.textContent = "ویرایش";
      editBtn.dataset.index = String(index);

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "btn-delete";
      deleteBtn.textContent = "حذف";
      deleteBtn.dataset.index = String(index);

      actionWrap.appendChild(editBtn);
      actionWrap.appendChild(deleteBtn);
      actionCell.appendChild(actionWrap);
      row.appendChild(actionCell);

      tableBody.appendChild(row);
    });

    updateStats();
  }

  function renderReservations() {
    if (!reservationsBody) return;
    reservationsBody.innerHTML = "";

    if (reservations.length === 0) {
      const emptyRow = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 6;
      td.className = "admin-empty-cell";
      td.textContent = "هنوز هیچ درخواست رزرو یا تست درایوی ثبت نشده است.";
      emptyRow.appendChild(td);
      reservationsBody.appendChild(emptyRow);
      updateStats();
      return;
    }

    reservations.forEach(function (item, idx) {
      const row = document.createElement("tr");

      const refCell = document.createElement("td");
      refCell.textContent = item.id || "-";
      row.appendChild(refCell);

      const typeCell = document.createElement("td");
      const badge = document.createElement("span");
      badge.className = "discount-tag";
      badge.textContent = item.type || "رزرو";
      typeCell.appendChild(badge);
      row.appendChild(typeCell);

      const carCell = document.createElement("td");
      carCell.textContent = item.carName || "-";
      row.appendChild(carCell);

      const customerCell = document.createElement("td");
      customerCell.textContent =
        (item.customerName || "-") + " (" + (item.customerContact || "-") + ")";
      row.appendChild(customerCell);

      const dateCell = document.createElement("td");
      dateCell.textContent = (item.preferredDate || "-") + " • " + (item.fulfillment || "نمایشگاه");
      row.appendChild(dateCell);

      const actionCell = document.createElement("td");
      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "btn-delete";
      removeBtn.textContent = "حذف";
      removeBtn.dataset.resIndex = String(idx);
      actionCell.appendChild(removeBtn);
      row.appendChild(actionCell);

      reservationsBody.appendChild(row);
    });

    updateStats();
  }

  if (imageInput) {
    imageInput.addEventListener("change", function () {
      const file = imageInput.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = function (e) {
        uploadedImageData = e.target.result;
        if (imagePreview) {
          imagePreview.src = uploadedImageData;
          imagePreview.style.display = "block";
        }
      };
      reader.readAsDataURL(file);
    });
  }

  if (addBtn) {
    addBtn.addEventListener("click", function () {
      clearMessage();
      const name = nameInput ? nameInput.value.trim() : "";
      const brand = brandSelect ? brandSelect.value : "";
      const type = typeSelect ? typeSelect.value : "";
      const price = priceInput ? parseFloat(priceInput.value) : NaN;
      const discountRaw = discountInput ? parseFloat(discountInput.value) : 0;
      const discount = isNaN(discountRaw) ? 0 : Math.min(90, Math.max(0, discountRaw));
      const description = descInput ? descInput.value.trim() : "";

      if (!name || isNaN(price) || price <= 0) {
        showMessage("لطفاً نام خودرو و قیمت معتبر را وارد کنید.", true);
        return;
      }

      if (editingIndex >= 0 && cars[editingIndex]) {
        const existing = cars[editingIndex];
        cars[editingIndex] = Object.assign({}, existing, {
          name: name,
          brand: brand || existing.brand || "bmw",
          type: type || existing.type || "coupe",
          price: price,
          discount: discount,
          image: uploadedImageData || existing.image,
          description: description || existing.description,
        });
        saveCarsData(cars);
        renderTable();
        resetForm();
        showMessage("اطلاعات خودرو با موفقیت ویرایش شد.", false);
      } else {
        const baseSlug = slugifyCarName(name);
        let uniqueSlug = baseSlug;
        let counter = 2;
        while (
          cars.some(function (c) {
            return c.slug === uniqueSlug;
          })
        ) {
          uniqueSlug = baseSlug + "-" + counter;
          counter += 1;
        }

        const newCar = {
          slug: uniqueSlug,
          name: name,
          brand: brand || "porsche",
          type: type || "coupe",
          price: price,
          discount: discount,
          featured: true,
          image: uploadedImageData || "bmw-m4.webp",
          description:
            description ||
            "خودروی لوکس دست‌چین‌شده با کیفیت ساخت بالا و عملکردی چشمگیر در جاده.",
          specs: {
            "حداکثر سرعت": "۲۸۰ کیلومتر بر ساعت",
            "قدرت موتور": "۵۰۰+ اسب بخار",
            "شتاب ۰ تا ۱۰۰": "۳.۶ ثانیه",
            "پیشرانه": "توئین‌توربو اسپرت",
          },
          features: ["حالت رانندگی اسپرت", "تودوزی چرم", "سیستم ناوبری", "سنسور پارک"],
        };

        cars.push(newCar);
        saveCarsData(cars);
        renderTable();
        resetForm();
        showMessage("خودروی جدید به موجودی اضافه شد.", false);
      }
    });
  }

  if (cancelEditBtn) {
    cancelEditBtn.addEventListener("click", function () {
      resetForm();
      clearMessage();
    });
  }

  if (resetDemoBtn) {
    resetDemoBtn.addEventListener("click", function () {
      cars = cloneDefaultCars();
      saveCarsData(cars);
      renderTable();
      resetForm();
      showMessage("داده‌های نمونه موجودی بازنشانی شد.", false);
    });
  }

  if (tableBody) {
    tableBody.addEventListener("click", function (e) {
      const indexAttr = e.target.dataset ? e.target.dataset.index : undefined;
      if (indexAttr === undefined) return;
      const idx = parseInt(indexAttr, 10);
      if (isNaN(idx) || !cars[idx]) return;

      if (e.target.classList.contains("btn-delete")) {
        cars.splice(idx, 1);
        saveCarsData(cars);
        if (editingIndex === idx) {
          resetForm();
        } else if (editingIndex > idx) {
          editingIndex -= 1;
        }
        renderTable();
        showMessage("خودرو از موجودی حذف شد.", false);
      } else if (e.target.classList.contains("btn-edit")) {
        const car = cars[idx];
        editingIndex = idx;
        uploadedImageData = "";

        if (nameInput) nameInput.value = car.name || "";
        if (brandSelect) brandSelect.value = car.brand || "";
        if (typeSelect) typeSelect.value = car.type || "";
        if (priceInput) priceInput.value = String(car.price || "");
        if (discountInput) discountInput.value = String(car.discount || 0);
        if (descInput) descInput.value = car.description || "";
        if (imagePreview) {
          imagePreview.src = resolveCarImagePath(car.image, true);
          imagePreview.style.display = "block";
        }

        if (formHeading) formHeading.textContent = "ویرایش خودرو: " + car.name;
        if (addBtn) addBtn.textContent = "ذخیره تغییرات";
        if (cancelEditBtn) cancelEditBtn.style.display = "inline-flex";
        clearMessage();

        if (formHeading) {
          formHeading.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }
    });
  }

  if (reservationsBody) {
    reservationsBody.addEventListener("click", function (e) {
      const idxAttr = e.target.dataset ? e.target.dataset.resIndex : undefined;
      if (idxAttr === undefined) return;
      const idx = parseInt(idxAttr, 10);
      if (isNaN(idx) || !reservations[idx]) return;
      reservations.splice(idx, 1);
      if (typeof saveReservations === "function") saveReservations(reservations);
      renderReservations();
    });
  }

  renderTable();
  renderReservations();
});
