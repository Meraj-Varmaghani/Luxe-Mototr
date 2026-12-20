"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Car, ContactMessage, Reservation, ReservationType } from "./cars";
import type { CarDraft } from "./cars-schema";
import { effectivePrice } from "./format";

const KEYS = {
  garage: "luxe:v2:garage",
} as const;

/** Inventory used to live in the browser; it is removed on first load. */
const LEGACY_CARS_KEY = "luxe:v2:cars";
/** Personal data used to live in the browser. It is removed on first load. */
const LEGACY_PII_KEYS = ["luxe:v2:messages", "luxe:v2:reservations"] as const;
const LEGACY_ADMIN_KEY = "luxe:v2:admin";

function readJSON<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, value: unknown): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function readGarage(): string[] {
  const value = readJSON<unknown>(KEYS.garage, []);
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function isCar(value: unknown): value is Car {
  if (!value || typeof value !== "object") return false;
  const car = value as Partial<Car>;
  return typeof car.slug === "string" && typeof car.name === "string" && typeof car.price === "number";
}

type ApiErrorPayload = {
  error?: {
    code?: string;
    message?: string;
    fields?: Array<{ field: string; message: string }>;
  };
};

/** Failed inventory mutation with the server's Persian message and field errors. */
export class CarMutationError extends Error {
  readonly fields: Array<{ field: string; message: string }>;

  constructor(message: string, fields: Array<{ field: string; message: string }> = []) {
    super(message);
    this.name = "CarMutationError";
    this.fields = fields;
  }
}

async function readApiError(response: Response, fallback: string): Promise<CarMutationError> {
  let payload: ApiErrorPayload | null = null;
  try {
    payload = (await response.json()) as ApiErrorPayload;
  } catch {
    payload = null;
  }
  const message = payload?.error?.message?.trim() || fallback;
  const fields = Array.isArray(payload?.error?.fields) ? payload.error.fields : [];
  return new CarMutationError(message, fields);
}

export type NewReservation = {
  type: ReservationType;
  carSlug: string;
  customerName: string;
  customerContact: string;
  preferredDate: string;
  fulfillment: string;
  consent: boolean;
  website?: string;
  startedAt?: number;
};

export type NewContactMessage = {
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  consent: boolean;
  website?: string;
  startedAt?: number;
};

type ServerMessage = {
  id: string;
  name: string;
  email: string;
  phone: string;
  subject?: string;
  message: string;
  status?: string;
  createdAt: string;
};

type ServerReservation = {
  id: string;
  type: ReservationType;
  carSlug: string;
  carName: string;
  price: number;
  customerName: string;
  customerContact: string;
  preferredDate: string;
  fulfillment: string;
  status?: string;
  createdAt: string;
};

function toMessage(row: ServerMessage): ContactMessage {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    message: row.message,
    createdAt: new Date(row.createdAt).toLocaleDateString("fa-IR"),
  };
}

function toReservation(row: ServerReservation): Reservation {
  return {
    id: row.id,
    type: row.type,
    carSlug: row.carSlug,
    carName: row.carName,
    price: row.price,
    customerName: row.customerName,
    customerContact: row.customerContact,
    preferredDate: row.preferredDate,
    fulfillment: row.fulfillment,
    createdAt: new Date(row.createdAt).toLocaleDateString("fa-IR"),
  };
}

/** Server-side search + paging for the admin lists (see /api/admin/*). */
export type AdminListQuery = { q?: string; offset?: number; limit?: number };

type LuxeState = {
  ready: boolean;
  cars: Car[];
  garage: string[];
  reservations: Reservation[];
  reservationsTotal: number;
  reservationsLoading: boolean;
  messages: ContactMessage[];
  messagesTotal: number;
  messagesLoading: boolean;
  isAdmin: boolean;
  /** `owner` may change data; `agent` can only read. Null when signed out. */
  role: "owner" | "agent" | null;
  toggleGarage: (slug: string) => boolean;
  isSaved: (slug: string) => boolean;
  /** Creates a car, or replaces `slug` when given. Rejects with CarMutationError. */
  saveCar: (draft: CarDraft, slug?: string) => Promise<Car>;
  deleteCar: (slug: string) => Promise<void>;
  resetCars: () => Promise<void>;
  addReservation: (input: NewReservation) => Promise<Reservation | null>;
  loadReservations: (query?: AdminListQuery) => Promise<void>;
  deleteReservation: (id: string) => Promise<boolean>;
  addMessage: (input: NewContactMessage) => Promise<{ record: ContactMessage; status: string } | null>;
  loadMessages: (query?: AdminListQuery) => Promise<void>;
  deleteMessage: (id: string) => Promise<boolean>;
  login: (identifier: string, password: string) => Promise<LoginResult>;
  verifyMfa: (code: string) => Promise<MfaVerifyResult>;
  logout: () => Promise<void>;
};

export type LoginResult =
  | { status: "ok" }
  | { status: "mfa"; expiresInSeconds: number }
  | { status: "error"; message: string };

export type MfaVerifyResult = { ok: true } | { ok: false; message: string; code?: string };

const LuxeContext = createContext<LuxeState | null>(null);

export function LuxeProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [cars, setCars] = useState<Car[]>([]);
  const [garage, setGarage] = useState<string[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [reservationsTotal, setReservationsTotal] = useState(0);
  const [reservationsLoading, setReservationsLoading] = useState(false);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [messagesTotal, setMessagesTotal] = useState(0);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [role, setRole] = useState<"owner" | "agent" | null>(null);

  // Rapid typing can return out of order; only the newest request may write state.
  const reservationRequest = useRef(0);
  const messageRequest = useRef(0);

  const loadReservations = useCallback(async (query: AdminListQuery = {}) => {
    const params = new URLSearchParams({
      q: query.q?.trim() ?? "",
      limit: String(query.limit ?? 20),
      offset: String(query.offset ?? 0),
    });
    const requestId = ++reservationRequest.current;
    setReservationsLoading(true);
    try {
      const response = await fetch(`/api/admin/reservations?${params}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (requestId !== reservationRequest.current) return;
      if (response.status === 401) {
        setIsAdmin(false);
        return;
      }
      if (!response.ok) return;
      const data = (await response.json()) as { items?: ServerReservation[]; total?: number };
      setReservations((data.items ?? []).map(toReservation));
      setReservationsTotal(data.total ?? 0);
    } catch {
      // Network failure: keep whatever we already have.
    } finally {
      if (requestId === reservationRequest.current) setReservationsLoading(false);
    }
  }, []);

  const loadMessages = useCallback(async (query: AdminListQuery = {}) => {
    const params = new URLSearchParams({
      q: query.q?.trim() ?? "",
      limit: String(query.limit ?? 20),
      offset: String(query.offset ?? 0),
    });
    const requestId = ++messageRequest.current;
    setMessagesLoading(true);
    try {
      const response = await fetch(`/api/admin/messages?${params}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (requestId !== messageRequest.current) return;
      if (response.status === 401) {
        setIsAdmin(false);
        return;
      }
      if (!response.ok) return;
      const data = (await response.json()) as { items?: ServerMessage[]; total?: number };
      setMessages((data.items ?? []).map(toMessage));
      setMessagesTotal(data.total ?? 0);
    } catch {
      // Network failure: keep whatever we already have.
    } finally {
      if (requestId === messageRequest.current) setMessagesLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.removeItem(LEGACY_CARS_KEY);
      for (const key of LEGACY_PII_KEYS) window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(LEGACY_ADMIN_KEY);
    } catch {
      // storage can be disabled; nothing to clean up
    }
    setGarage(readGarage());

    let cancelled = false;

    async function hydrate() {
      const carsRequest = fetch("/api/cars?limit=200", { cache: "no-store" })
        .then(async (response) => {
          if (!response.ok) return null;
          const data = (await response.json()) as { items?: unknown };
          return Array.isArray(data.items) ? data.items.filter(isCar) : null;
        })
        .catch(() => null);

      const sessionRequest = fetch("/api/auth/session", { credentials: "include", cache: "no-store" })
        .then((response) => response.json() as Promise<{ authenticated?: boolean; user?: { role?: "owner" | "agent" } }>)
        .catch(() => null);

      const [loadedCars, session] = await Promise.all([carsRequest, sessionRequest]);
      if (cancelled) return;

      if (loadedCars) {
        setCars(loadedCars);
        // Drop garage entries for cars that no longer exist, but only after a
        // successful inventory read so a network error never wipes the garage.
        const currentGarage = readGarage();
        const pruned = currentGarage.filter((slug) =>
          loadedCars.some((car) => car.slug === slug),
        );
        if (pruned.length !== currentGarage.length) {
          writeJSON(KEYS.garage, pruned);
          setGarage(pruned);
        }
      }
      setIsAdmin(Boolean(session?.authenticated));
      setRole(session?.authenticated ? (session.user?.role ?? "agent") : null);
      setReady(true);
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    function sync(event: StorageEvent) {
      if (event.key === KEYS.garage) setGarage(readGarage());
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [ready]);

  const toggleGarage = useCallback((slug: string) => {
    const added = !garage.includes(slug);
    const next = added ? [...garage, slug] : garage.filter((item) => item !== slug);
    writeJSON(KEYS.garage, next);
    setGarage(next);
    return added;
  }, [garage]);

  const isSaved = useCallback((slug: string) => garage.includes(slug), [garage]);

  const saveCar = useCallback(async (draft: CarDraft, slug?: string): Promise<Car> => {
    let response: Response;
    try {
      response = await fetch(slug ? `/api/admin/cars/${encodeURIComponent(slug)}` : "/api/admin/cars", {
        method: slug ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(draft),
      });
    } catch {
      throw new CarMutationError("ارتباط با سرور برقرار نشد؛ لطفاً دوباره تلاش کنید.");
    }

    if (response.status === 401) setIsAdmin(false);
    if (!response.ok) throw await readApiError(response, "ذخیرهٔ خودرو ممکن نشد.");

    let payload: { car?: unknown } | null = null;
    try {
      payload = (await response.json()) as { car?: unknown };
    } catch {
      payload = null;
    }
    const car = payload?.car;
    if (!isCar(car)) throw new CarMutationError("پاسخ سرور نامعتبر بود؛ موجودی را دوباره بارگذاری کنید.");

    setCars((current) => {
      const next = [car, ...current.filter((item) => item.slug !== car.slug)];
      return next.sort((a, b) => Number(b.featured) - Number(a.featured));
    });
    return car;
  }, []);

  const deleteCar = useCallback(async (slug: string): Promise<void> => {
    let response: Response;
    try {
      response = await fetch(`/api/admin/cars/${encodeURIComponent(slug)}`, {
        method: "DELETE",
        credentials: "include",
      });
    } catch {
      throw new CarMutationError("ارتباط با سرور برقرار نشد؛ لطفاً دوباره تلاش کنید.");
    }

    if (response.status === 401) setIsAdmin(false);
    if (!response.ok && response.status !== 204) {
      throw await readApiError(response, "حذف خودرو ممکن نشد.");
    }

    setCars((current) => current.filter((item) => item.slug !== slug));
    if (garage.includes(slug)) {
      const nextGarage = garage.filter((item) => item !== slug);
      writeJSON(KEYS.garage, nextGarage);
      setGarage(nextGarage);
    }
  }, [garage]);

  const resetCars = useCallback(async (): Promise<void> => {
    let response: Response;
    try {
      response = await fetch("/api/admin/cars/restore", {
        method: "POST",
        credentials: "include",
      });
    } catch {
      throw new CarMutationError("ارتباط با سرور برقرار نشد؛ لطفاً دوباره تلاش کنید.");
    }

    if (response.status === 401) setIsAdmin(false);
    if (!response.ok) throw await readApiError(response, "بازنشانی موجودی ممکن نشد.");

    let payload: { items?: unknown } | null = null;
    try {
      payload = (await response.json()) as { items?: unknown };
    } catch {
      payload = null;
    }
    if (!Array.isArray(payload?.items)) {
      throw new CarMutationError("پاسخ سرور نامعتبر بود؛ صفحه را دوباره بارگذاری کنید.");
    }
    setCars(payload.items.filter(isCar));
  }, []);

  const addReservation = useCallback(
    async (input: NewReservation): Promise<Reservation | null> => {
      const car = cars.find((item) => item.slug === input.carSlug);
      if (!car) return null;

      try {
        const response = await fetch("/api/reservations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        if (!response.ok) return null;
        const data = (await response.json()) as { id: string; createdAt?: string };

        const record: Reservation = {
          id: data.id,
          type: input.type,
          carSlug: car.slug,
          carName: car.name,
          price: effectivePrice(car.price, car.discount),
          customerName: input.customerName,
          customerContact: input.customerContact,
          preferredDate: input.preferredDate,
          fulfillment: input.fulfillment,
          createdAt: new Date().toLocaleDateString("fa-IR"),
        };
        return record;
      } catch {
        return null;
      }
    },
    [cars],
  );

  const deleteReservation = useCallback(async (id: string): Promise<boolean> => {
    try {
      const response = await fetch(`/api/admin/reservations/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      return response.ok || response.status === 204;
    } catch {
      return false;
    }
  }, []);

  const addMessage = useCallback(async (input: NewContactMessage): Promise<{ record: ContactMessage; status: string } | null> => {
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!response.ok) return null;
      const data = (await response.json()) as { id: string; status?: string };
      return {
        record: {
          id: data.id,
          name: input.name,
          email: input.email,
          phone: input.phone,
          message: input.message,
          createdAt: new Date().toLocaleDateString("fa-IR"),
        },
        status: data.status ?? "new",
      };
    } catch {
      return null;
    }
  }, []);

  const deleteMessage = useCallback(async (id: string): Promise<boolean> => {
    try {
      const response = await fetch(`/api/admin/messages/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      return response.ok || response.status === 204;
    } catch {
      return false;
    }
  }, []);

  const login = useCallback(
    async (identifier: string, password: string): Promise<LoginResult> => {
      try {
        // One field for both: anything with "@" is an email, otherwise a phone.
        const trimmed = identifier.trim();
        const credentials = trimmed.includes("@")
          ? { email: trimmed, password }
          : { phone: trimmed, password };
        const response = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(credentials),
        });
        const data = (await response.json().catch(() => null)) as {
          mfaRequired?: boolean;
          expiresInSeconds?: number;
          user?: { role?: "owner" | "agent" };
          error?: { message?: string };
        } | null;
        if (!response.ok) {
          return {
            status: "error",
            message: data?.error?.message ?? "نام کاربری یا رمز عبور اشتباه است.",
          };
        }
        if (data?.mfaRequired) {
          return { status: "mfa", expiresInSeconds: data.expiresInSeconds ?? 300 };
        }
        setIsAdmin(true);
        setRole(data?.user?.role ?? "agent");
        return { status: "ok" };
      } catch {
        return { status: "error", message: "ارتباط با سرور برقرار نشد. دوباره امتحان کنید." };
      }
    },
    [],
  );

  const verifyMfa = useCallback(async (code: string): Promise<MfaVerifyResult> => {
    try {
      const response = await fetch("/api/auth/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ code: code.trim() }),
      });
      const data = (await response.json().catch(() => null)) as {
        user?: { role?: "owner" | "agent" };
        error?: { code?: string; message?: string };
      } | null;
      if (!response.ok) {
        return {
          ok: false,
          message: data?.error?.message ?? "کد تأیید اشتباه است.",
          code: data?.error?.code,
        };
      }
      setIsAdmin(true);
      setRole(data?.user?.role ?? "agent");
      return { ok: true };
    } catch {
      return { ok: false, message: "ارتباط با سرور برقرار نشد. دوباره امتحان کنید." };
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    } catch {
      // the cookie may already be gone
    }
    setIsAdmin(false);
    setRole(null);
    setMessages([]);
    setMessagesTotal(0);
    setReservations([]);
    setReservationsTotal(0);
  }, []);

  const value = useMemo<LuxeState>(
    () => ({
      ready,
      cars,
      garage,
      reservations,
      reservationsTotal,
      reservationsLoading,
      messages,
      messagesTotal,
      messagesLoading,
      isAdmin,
      role,
      toggleGarage,
      isSaved,
      saveCar,
      deleteCar,
      resetCars,
      addReservation,
      loadReservations,
      deleteReservation,
      addMessage,
      loadMessages,
      deleteMessage,
      login,
      verifyMfa,
      logout,
    }),
    [
      ready,
      cars,
      garage,
      reservations,
      reservationsTotal,
      reservationsLoading,
      messages,
      messagesTotal,
      messagesLoading,
      isAdmin,
      role,
      toggleGarage,
      isSaved,
      saveCar,
      deleteCar,
      resetCars,
      addReservation,
      loadReservations,
      deleteReservation,
      addMessage,
      loadMessages,
      deleteMessage,
      login,
      verifyMfa,
      logout,
    ],
  );

  return <LuxeContext.Provider value={value}>{children}</LuxeContext.Provider>;
}

export function useLuxe(): LuxeState {
  const context = useContext(LuxeContext);
  if (!context) throw new Error("useLuxe must be used inside LuxeProvider");
  return context;
}
