'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowLeft, Palette } from 'lucide-react';

const LazyArtCodingStudio = dynamic(
  () => import('@/components/art-studio/ArtCodingStudio').then((m) => m.ArtCodingStudio),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm font-medium text-slate-600 shadow-sm">
        Loading Art &amp; Turtle Creative Coding Studio...
      </div>
    ),
  },
);

/**
 * Staff / owner-accessible preview route for Phase A Art Studio Creative Coding (P2A-066).
 * Protected by the Student Enrichment Under Construction gate (`StudentEnrichmentGate`) for signed-out
 * visitors; performs zero Firestore writes and zero AI credit deductions on the preview route itself.
 * Strictly lazy-loaded so core school management pages never pay enrichment bundle cost.
 */
export default function ArtStudioPilotPreviewPage() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-50 via-indigo-50/30 to-white px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-7xl space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-white/90 px-5 py-3.5 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Palette className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-900">
                GAM EDU — Phase A Art Studio Preview (Staff / Owner Review)
              </h1>
              <p className="text-xs text-slate-600">
                9 Guided Creative Projects (incl. Original Ghanaian-Inspired Geometric Patterns) + Free Draw Mode • Deterministic, Zero AI/Firestore Cost
              </p>
            </div>
          </div>
          <Link
            href="/dashboard/coding-club"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" /> Coding Hub
          </Link>
        </header>

        <LazyArtCodingStudio />
      </div>
    </main>
  );
}
