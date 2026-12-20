// داده‌های مشترک موجودی خودرو، گاراژ شخصی و رزروها با ذخیره‌سازی در localStorage
const CARS_STORAGE_KEY = "luxe_motors_cars_fa_v1";
const GARAGE_STORAGE_KEY = "luxe_motors_saved_fa_v1";
const RESERVATIONS_STORAGE_KEY = "luxe_motors_reservations_fa_v1";

const DEFAULT_CARS_DATA = [
  {
    slug: "bmw-m4",
    name: "BMW M4",
    brand: "bmw",
    type: "coupe",
    price: 120000,
    discount: 0,
    featured: true,
    image: "bmw-m4.webp",
    description:
      "ترکیبی بی‌نقص از عملکرد مسابقه‌ای و کاربری روزمره؛ BMW M4 با طراحی تهاجمی و مدرن، تجربه‌ای هیجان‌انگیز و ماندگار از رانندگی را ارائه می‌دهد.",
    specs: {
      "حداکثر سرعت": "۲۵۰ کیلومتر بر ساعت",
      "قدرت موتور": "۵۰۳ اسب بخار",
      "شتاب ۰ تا ۱۰۰": "۳.۹ ثانیه",
      "پیشرانه": "۳.۰ لیتر توئین‌توربو ۶ سیلندر",
    },
    features: ["حالت رانندگی اسپرت", "تودوزی چرم طبیعی", "سیستم ناوبری هوشمند", "سنسور پارک جلو و عقب"],
  },
  {
    slug: "ferrari-488",
    name: "Ferrari 488",
    brand: "ferrari",
    type: "coupe",
    price: 220000,
    discount: 10,
    featured: true,
    image: "ferrari-488.webp",
    description:
      "Ferrari 488 شاهکاری از مهندسی ایتالیایی است که قلب تپنده‌ی ۸ سیلندر توئین‌توربو را با فرمان‌پذیری فوق‌العاده دقیق ترکیب می‌کند.",
    specs: {
      "حداکثر سرعت": "۳۳۰ کیلومتر بر ساعت",
      "قدرت موتور": "۶۶۱ اسب بخار",
      "شتاب ۰ تا ۱۰۰": "۳.۰ ثانیه",
      "پیشرانه": "۳.۹ لیتر توئین‌توربو V8",
    },
    features: ["تزئینات فیبر کربن", "سیستم لانچ کنترل", "صندلی‌های مسابقه‌ای", "دوربین دید عقب"],
  },
  {
    slug: "mercedes-amg-gt",
    name: "Mercedes AMG GT",
    brand: "mercedes",
    type: "sedan",
    price: 105000,
    discount: 0,
    featured: true,
    image: "mercedes-amg-gt.webp",
    description:
      "Mercedes AMG GT طراحی اصیل و ماندگار را با موتور دست‌ساز AMG پیوند می‌دهد تا تجربه‌ای لوکس، قدرتمند و آرامش‌بخش خلق کند.",
    specs: {
      "حداکثر سرعت": "۳۱۰ کیلومتر بر ساعت",
      "قدرت موتور": "۵۲۳ اسب بخار",
      "شتاب ۰ تا ۱۰۰": "۳.۹ ثانیه",
      "پیشرانه": "۴.۰ لیتر توئین‌توربو V8",
    },
    features: ["سیستم تعلیق تطبیقی", "سیستم صوتی Burmester", "نورپردازی داخلی", "گرم‌کن صندلی‌ها"],
  },
];

const BODY_TYPE_LABELS = {
  coupe: "کوپه",
  sedan: "سدان",
  suv: "شاسی‌بلند",
};

function getTypeLabelFa(type) {
  const key = String(type || "").toLowerCase();
  return BODY_TYPE_LABELS[key] || type || "لوکس";
}

function toPersianDigits(val) {
  return String(val).replace(/\d/g, function (d) {
    return "۰۱۲۳۴۵۶۷۸۹"[Number(d)];
  });
}

function cloneDefaultCars() {
  return JSON.parse(JSON.stringify(DEFAULT_CARS_DATA));
}

function getCarsData() {
  try {
    const saved = localStorage.getItem(CARS_STORAGE_KEY);
    if (!saved) return cloneDefaultCars();
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : cloneDefaultCars();
  } catch (err) {
    return cloneDefaultCars();
  }
}

function saveCarsData(cars) {
  try {
    localStorage.setItem(CARS_STORAGE_KEY, JSON.stringify(cars));
  } catch (err) {
    // نادیده گرفتن خطای محدودیت حافظه مرورگر
  }
}

function getSavedSlugs() {
  try {
    const raw = localStorage.getItem(GARAGE_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    return [];
  }
}

function saveSavedSlugs(slugs) {
  try {
    localStorage.setItem(GARAGE_STORAGE_KEY, JSON.stringify(slugs));
  } catch (err) {
    // نادیده گرفتن خطا
  }
}

function toggleSavedSlug(slug) {
  const slugs = getSavedSlugs();
  const idx = slugs.indexOf(slug);
  let added = false;
  if (idx >= 0) {
    slugs.splice(idx, 1);
  } else {
    slugs.push(slug);
    added = true;
  }
  saveSavedSlugs(slugs);
  return { added: added, slugs: slugs };
}

function getReservations() {
  try {
    const raw = localStorage.getItem(RESERVATIONS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    return [];
  }
}

function saveReservations(list) {
  try {
    localStorage.setItem(RESERVATIONS_STORAGE_KEY, JSON.stringify(list));
  } catch (err) {
    // نادیده گرفتن خطا
  }
}

function addReservation(entry) {
  const list = getReservations();
  const record = Object.assign(
    {
      id: "LM-" + Math.floor(100000 + Math.random() * 900000),
      createdAt: new Date().toLocaleDateString("fa-IR"),
    },
    entry
  );
  list.unshift(record);
  saveReservations(list);
  return record;
}

function resolveCarImagePath(image, isInPagesFolder) {
  if (!image) {
    return (isInPagesFolder ? "../images/" : "images/") + "bmw-m4.webp";
  }
  if (image.startsWith("data:") || image.startsWith("http://") || image.startsWith("https://")) {
    return image;
  }
  return (isInPagesFolder ? "../images/" : "images/") + image;
}

function formatCarPrice(price) {
  return Number(price || 0).toLocaleString("fa-IR") + " دلار";
}

function getDiscountedPrice(price, discount) {
  const numericPrice = Number(price) || 0;
  const numericDiscount = Number(discount) || 0;
  if (numericDiscount <= 0) return numericPrice;
  return Math.round(numericPrice * (1 - numericDiscount / 100));
}

function getEffectiveCarPrice(car) {
  return getDiscountedPrice(car ? car.price : 0, car ? car.discount : 0);
}

function slugifyCarName(name) {
  return (
    String(name || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "custom-car"
  );
}

const carsData = getCarsData();
