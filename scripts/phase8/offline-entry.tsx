import React from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/manrope";
import "../../frontend/src/style.css";
import App, { type Health } from "../../frontend/src/App";
import type { Product } from "../../frontend/src/catalog";
import type { QueryResponse } from "../../backend/src/contracts";

declare const __OFFLINE_DEMO__: {
  listings: Product[];
  health: Health;
  questions: string[];
  answers: QueryResponse[];
};

const { health, questions, answers, listings } = __OFFLINE_DEMO__;
const normalize = (q: string) =>
  q
    .trim()
    .replace(/[?.!]$/, "")
    .toLowerCase();
const answer = (question: string) => {
  const i = questions.findIndex((q) => normalize(q) === normalize(question));
  return answers[i < 0 ? questions.length : i];
};
createRoot(document.getElementById("root")!).render(
  <App listings={listings} offline={{ health, answer }} />,
);
