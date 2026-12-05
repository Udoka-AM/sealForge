import type { Metadata } from "next";
import { AccessForm } from "./access-form";

export const metadata: Metadata = {
  title: "Private preview",
  robots: { index: false, follow: false, nocache: true },
};

export default function AccessPage() {
  return (
    <div className="mx-auto max-w-[420px] space-y-5 py-10">
      <h1 className="text-[28px] leading-[34px] font-semibold tracking-tight">Private preview</h1>
      <p className="text-muted">Enter the personal access key you were given.</p>
      <AccessForm />
    </div>
  );
}
