import type { Metadata } from "next";
import { NewWorkForm } from "./new-work-form";

export const metadata: Metadata = { title: "New work" };

export default function NewWorkPage() {
  return <NewWorkForm />;
}
