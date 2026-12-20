"use client";

import { RotateCcw, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { Button, buttonStyles } from "@/components/ui/button";
import { Container } from "@/components/ui/layout-bits";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Container className="flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
      <span className="grid size-20 place-items-center rounded-3xl border border-danger/25 bg-danger/10 text-danger">
        <TriangleAlert className="size-9" />
      </span>
      <h1 className="mt-6 text-2xl font-black sm:text-3xl">مشکلی پیش آمد</h1>
      <p className="mt-3 max-w-md text-sm leading-7 text-muted">
        این بخش در حال حاضر بارگذاری نشد. یک بار دیگر تلاش کنید؛ اگر ادامه داشت، از صفحهٔ اصلی شروع
        کنید.
      </p>
      {error.digest ? (
        <p className="mt-2 text-[11px] text-faint" dir="ltr">
          {error.digest}
        </p>
      ) : null}
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button onClick={reset}>
          <RotateCcw className="size-4" />
          تلاش دوباره
        </Button>
        <Link href="/" className={buttonStyles({ variant: "secondary" })}>
          صفحهٔ اصلی
        </Link>
      </div>
    </Container>
  );
}
