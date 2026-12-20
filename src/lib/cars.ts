export type BodyType = "coupe" | "sedan" | "suv";

export type Car = {
  slug: string;
  name: string;
  brand: string;
  type: BodyType;
  price: number;
  discount: number;
  featured: boolean;
  image: string;
  description: string;
  specs: Record<string, string>;
  features: string[];
};

export type ReservationType = "reserve" | "test-drive";

export type Reservation = {
  id: string;
  type: ReservationType;
  carSlug: string;
  carName: string;
  price: number;
  customerName: string;
  customerContact: string;
  preferredDate: string;
  fulfillment: string;
  createdAt: string;
};

export type ContactMessage = {
  id: string;
  name: string;
  email: string;
  phone: string;
  message: string;
  createdAt: string;
};

export const BRAND_LABELS: Record<string, string> = {
  bmw: "BMW",
  mercedes: "Mercedes-Benz",
  ferrari: "Ferrari",
  porsche: "Porsche",
  audi: "Audi",
  landrover: "Land Rover",
};

/** Persian spellings so the search box matches "فراری" as well as "Ferrari". */
export const BRAND_FA: Record<string, string> = {
  bmw: "بی ام و بیامو",
  mercedes: "مرسدس بنز مرسدسبنز",
  ferrari: "فراری",
  porsche: "پورشه",
  audi: "آدی",
  landrover: "لند روور لندروور",
};

export const BODY_TYPE_LABELS: Record<BodyType, string> = {
  coupe: "کوپه",
  sedan: "سدان",
  suv: "شاسی‌بلند",
};

export function brandLabel(brand: string): string {
  return BRAND_LABELS[brand.toLowerCase()] ?? brand.toUpperCase();
}

export function typeLabel(type: string): string {
  return BODY_TYPE_LABELS[type as BodyType] ?? "لوکس";
}

export const SEED_CARS: Car[] = [
  {
    slug: "bmw-m4",
    name: "BMW M4 Competition",
    brand: "bmw",
    type: "coupe",
    price: 120000,
    discount: 0,
    featured: true,
    image: "/images/bmw-m4.webp",
    description:
      "ترکیبی بی‌نقص از عملکرد مسابقه‌ای و کاربری روزمره؛ BMW M4 Competition با پیشرانهٔ توئین‌توربو، شاسی دقیق و طراحی تهاجمی، تجربه‌ای هیجان‌انگیز و ماندگار از رانندگی می‌سازد.",
    specs: {
      "حداکثر سرعت": "۲۵۰ کیلومتر بر ساعت",
      "قدرت موتور": "۵۰۳ اسب بخار",
      "شتاب ۰ تا ۱۰۰": "۳.۹ ثانیه",
      "پیشرانه": "۳.۰ لیتر توئین‌توربو ۶ سیلندر",
      "گیربکس": "۸ سرعته اتوماتیک",
      "مصرف ترکیبی": "۱۰.۲ لیتر در ۱۰۰ کیلومتر",
    },
    features: [
      "حالت رانندگی اسپرت",
      "تودوزی چرم مری‌لدر",
      "سیستم ناوبری هوشمند",
      "سنسور پارک جلو و عقب",
      "نمایشگر هدآپ",
      "سیستم صوتی هارمن کاردون",
    ],
  },
  {
    slug: "ferrari-488",
    name: "Ferrari 488 GTB",
    brand: "ferrari",
    type: "coupe",
    price: 220000,
    discount: 10,
    featured: true,
    image: "/images/ferrari-488.webp",
    description:
      "Ferrari 488 GTB شاهکاری از مهندسی ایتالیایی است که قلب تپندهٔ ۸ سیلندر توئین‌توربو را با فرمان‌پذیری فوق‌العاده دقیق و آیرودینامیک فعال ترکیب می‌کند.",
    specs: {
      "حداکثر سرعت": "۳۳۰ کیلومتر بر ساعت",
      "قدرت موتور": "۶۶۱ اسب بخار",
      "شتاب ۰ تا ۱۰۰": "۳.۰ ثانیه",
      "پیشرانه": "۳.۹ لیتر توئین‌توربو V8",
      "گیربکس": "۷ سرعته دوکلاچه",
      "مصرف ترکیبی": "۱۱.۴ لیتر در ۱۰۰ کیلومتر",
    },
    features: [
      "تزئینات فیبر کربن",
      "سیستم لانچ کنترل",
      "صندلی‌های مسابقه‌ای",
      "دوربین دید عقب",
      "تعلیق تطبیقی",
      "ترمزهای سرامیکی کربنی",
    ],
  },
  {
    slug: "mercedes-amg-gt",
    name: "Mercedes-AMG GT 63",
    brand: "mercedes",
    type: "sedan",
    price: 105000,
    discount: 5,
    featured: true,
    image: "/images/mercedes-amg-gt.webp",
    description:
      "Mercedes-AMG GT 63 طراحی اصیل و ماندگار را با موتور دست‌ساز AMG پیوند می‌دهد تا تجربه‌ای لوکس، قدرتمند و آرامش‌بخش برای سفرهای شهری و جاده‌های باز بسازد.",
    specs: {
      "حداکثر سرعت": "۳۱۰ کیلومتر بر ساعت",
      "قدرت موتور": "۵۲۳ اسب بخار",
      "شتاب ۰ تا ۱۰۰": "۳.۹ ثانیه",
      "پیشرانه": "۴.۰ لیتر توئین‌توربو V8",
      "گیربکس": "۹ سرعته اتوماتیک",
      "مصرف ترکیبی": "۱۲.۱ لیتر در ۱۰۰ کیلومتر",
    },
    features: [
      "سیستم تعلیق تطبیقی",
      "سیستم صوتی Burmester",
      "نورپردازی داخلی ۶۴ رنگ",
      "گرم‌کن و سردکن صندلی‌ها",
      "دستیار رانندگی نیمه‌خودکار",
      "سقف پانوراما",
    ],
  },
];
