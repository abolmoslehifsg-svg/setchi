"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import ProductForm from "@/components/seller/ProductForm";

function Inner() {
  const id = useSearchParams().get("id");
  return <ProductForm key={id ?? "new"} productId={id} />;
}
export default function Page() {
  return <Suspense fallback={null}><Inner /></Suspense>;
}
