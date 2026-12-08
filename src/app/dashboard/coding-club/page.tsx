'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Code, Bot, Puzzle, ExternalLink, Play, Maximize2, Sparkles, Terminal, Database, Palette } from 'lucide-react';

const LabLoading = ({ label }: { label: string }) => (
  <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-300">
    Loading {label}...
  </div>
);

// Lazy-load all Coding Club labs so inactive tabs never download JS or boot Pyodide unseen (P2A-025)
const LazyArtCodingStudio = dynamic(
  () => import('@/components/art-studio/ArtCodingStudio').then((m) => m.ArtCodingStudio),
  { ssr: false, loading: () => <LabLoading label="Art & Turtle Coding Studio" /> },
);
const LazyCodingPilotChallengesPanel = dynamic(
  () => import('@/components/coding-platform/CodingPilotChallengesPanel').then((m) => m.CodingPilotChallengesPanel),
  { ssr: false, loading: () => <LabLoading label="Guided Coding Pilots" /> },
);
const LazyLogicLabPage = dynamic(() => import('./logic-lab/page'), {
  ssr: false,
  loading: () => <LabLoading label="Logic Lab" />,
});
const LazyPythonAcademyPage = dynamic(() => import('./python-academy/page'), {
  ssr: false,
  loading: () => <LabLoading label="Python Academy" />,
});
const LazySqlLabPage = dynamic(() => import('./sql-lab/page'), {
  ssr: false,
  loading: () => <LabLoading label="SQL Lab" />,
});
import CreditBalance from '@/components/CreditBalance';
import { useRole } from '@/context/role-context';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import {
  CURATED_SCRATCH_PROJECTS,
  SCRATCH_EMBED_ALLOW,
  SCRATCH_EMBED_SANDBOX,
  canPreviewCustomScratchProject,
  resolveAllowedScratchEmbed,
} from '@/lib/coding-platform/scratch-embed-policy';

export default function CodingClubPage() {
  const { role } = useRole();
  const canUseCustomProject = canPreviewCustomScratchProject(role);
  const [previewId, setPreviewId] = useState(CURATED_SCRATCH_PROJECTS[0].id);
  const [projectLink, setProjectLink] = useState('');
  const [linkError, setLinkError] = useState('');
  const previewTitle =
    CURATED_SCRATCH_PROJECTS.find((p) => p.id === previewId)?.title || `Project ${previewId}`;

  const openLink = () => {
    const res = resolveAllowedScratchEmbed(projectLink, { role });
    if (!res.allowed || !res.projectId) {
      setLinkError(res.reason || 'This project cannot be embedded.');
      return;
    }
    setLinkError('');
    setPreviewId(res.projectId);
  };

  return (
    <div className="bg-slate-950 min-h-screen text-slate-100 p-6 relative rounded-3xl border border-slate-900 shadow-2xl overflow-hidden flex flex-col">
      {/* Ambient glowing blobs */}
      <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-fuchsia-500/5 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-0 right-1/4 w-[500px] h-[500px] bg-violet-500/5 rounded-full blur-3xl pointer-events-none"></div>

      <div className="relative z-10 space-y-6 flex-1 flex flex-col min-h-0">
        {/* Deep fuchsia/indigo cyber hacker header banner */}
        <div className="bg-gradient-to-r from-fuchsia-950/20 via-slate-900 to-indigo-950/20 border border-slate-800/80 rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 relative overflow-hidden shadow-2xl">
          {/* subtle interior glow */}
          <div className="absolute top-0 right-0 w-64 h-64 bg-fuchsia-500/10 rounded-full blur-2xl pointer-events-none"></div>
          
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-fuchsia-500/20 border border-fuchsia-500/30 flex items-center justify-center shadow-lg shadow-fuchsia-500/10">
              <Code className="w-8 h-8 text-fuchsia-400 animate-pulse" />
            </div>
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight text-white flex items-center gap-2">
                Coding & Logic Hub
              </h1>
              <p className="text-slate-400 text-sm mt-1">
                Explore different ways to code, from visual Scratch blocks to advanced Python development.
              </p>
            </div>
          </div>
          
          <div className="flex items-center justify-end">
            <CreditBalance />
          </div>
        </div>

        <Tabs defaultValue="art_studio" className="w-full flex-1 flex flex-col min-h-0">
          <TabsList className="grid w-full grid-cols-2 sm:grid-cols-6 p-1 bg-slate-900 border border-slate-800/60 rounded-2xl shrink-0">
            <TabsTrigger value="art_studio" className="rounded-xl font-bold py-2.5 text-xs sm:text-sm text-slate-400 hover:text-white transition-all data-[state=active]:bg-gradient-to-r data-[state=active]:from-indigo-600 data-[state=active]:to-violet-600 data-[state=active]:text-white data-[state=active]:shadow-lg data-[state=active]:shadow-indigo-500/20">
              <Palette className="mr-2 h-4 w-4" /> Art &amp; Turtle Studio
            </TabsTrigger>
            <TabsTrigger value="coding_pilots" className="rounded-xl font-bold py-2.5 text-xs sm:text-sm text-slate-400 hover:text-white transition-all data-[state=active]:bg-gradient-to-r data-[state=active]:from-emerald-600 data-[state=active]:to-cyan-600 data-[state=active]:text-white data-[state=active]:shadow-lg data-[state=active]:shadow-emerald-500/20">
              <Sparkles className="mr-2 h-4 w-4" /> Guided Coding Pilots
            </TabsTrigger>
            <TabsTrigger value="scratch" className="rounded-xl font-bold py-2.5 text-xs sm:text-sm text-slate-400 hover:text-white transition-all data-[state=active]:bg-gradient-to-r data-[state=active]:from-fuchsia-600 data-[state=active]:to-violet-600 data-[state=active]:text-white data-[state=active]:shadow-lg data-[state=active]:shadow-fuchsia-500/20">
              <Puzzle className="mr-2 h-4 w-4" /> Scratch Playground
            </TabsTrigger>
            <TabsTrigger value="logic_lab" className="rounded-xl font-bold py-2.5 text-xs sm:text-sm text-slate-400 hover:text-white transition-all data-[state=active]:bg-gradient-to-r data-[state=active]:from-fuchsia-600 data-[state=active]:to-violet-600 data-[state=active]:text-white data-[state=active]:shadow-lg data-[state=active]:shadow-fuchsia-500/20">
              <Bot className="mr-2 h-4 w-4" /> Logic Lab (Python)
            </TabsTrigger>
            <TabsTrigger value="python_academy" className="rounded-xl font-bold py-2.5 text-xs sm:text-sm text-slate-400 hover:text-white transition-all data-[state=active]:bg-gradient-to-r data-[state=active]:from-fuchsia-600 data-[state=active]:to-violet-600 data-[state=active]:text-white data-[state=active]:shadow-lg data-[state=active]:shadow-fuchsia-500/20">
              <Code className="mr-2 h-4 w-4" /> Python Academy
            </TabsTrigger>
            <TabsTrigger value="sql_lab" className="rounded-xl font-bold py-2.5 text-xs sm:text-sm text-slate-400 hover:text-white transition-all data-[state=active]:bg-gradient-to-r data-[state=active]:from-emerald-600 data-[state=active]:to-teal-600 data-[state=active]:text-white data-[state=active]:shadow-lg data-[state=active]:shadow-emerald-500/20">
              <Database className="mr-2 h-4 w-4" /> SQL Lab (Databases)
            </TabsTrigger>
          </TabsList>

          {/* ===== ART & TURTLE STUDIO TAB (Step 5H) ===== */}
          <TabsContent
            value="art_studio"
            className="mt-6 flex-1 flex flex-col data-[state=inactive]:hidden"
          >
            <LazyArtCodingStudio />
          </TabsContent>

          {/* ===== GUIDED CODING PILOTS TAB (P2A-011) ===== */}
          <TabsContent
            value="coding_pilots"
            className="mt-6 flex-1 flex flex-col data-[state=inactive]:hidden"
          >
            <LazyCodingPilotChallengesPanel />
          </TabsContent>

          {/* ===== SCRATCH TAB ===== */}
          <TabsContent
            value="scratch"
            className="mt-6 flex-1 flex flex-col data-[state=inactive]:hidden min-h-[600px]"
          >
            <Card className="flex-1 flex flex-col overflow-hidden border border-slate-800 bg-slate-900/40 backdrop-blur-md rounded-3xl shadow-2xl">
              {/* Header */}
              <div className="bg-slate-950/80 border-b border-slate-900/60 py-4 px-6 flex justify-between items-center shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center">
                    <Puzzle className="h-5 w-5 text-orange-400" />
                  </div>
                  <div>
                    <h2 className="text-md font-black uppercase tracking-tight text-white">Scratch Studio</h2>
                    <p className="text-[10px] text-slate-500 uppercase font-black tracking-widest mt-0.5">
                      Interactive Visual Coding Playground
                    </p>
                  </div>
                </div>
                <Badge variant="outline" className="bg-orange-500/10 text-orange-400 border border-orange-500/25">Free sandbox</Badge>
              </div>

              {/* Body: split into project viewer + launch panel */}
              <div className="flex-1 p-0 flex flex-col lg:flex-row overflow-hidden min-h-0">

                {/* LEFT: Embedded starter project */}
                <div className="flex-1 bg-slate-950 flex flex-col overflow-hidden relative">
                  <div className="bg-slate-900/80 px-4 py-2.5 flex items-center justify-between border-b border-slate-950 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <div className="w-2.5 h-2.5 rounded-full bg-red-500/80"></div>
                      <div className="w-2.5 h-2.5 rounded-full bg-yellow-500/80"></div>
                      <div className="w-2.5 h-2.5 rounded-full bg-green-500/80"></div>
                      <span className="text-[10px] font-mono text-slate-500 ml-2 truncate max-w-[220px]">{previewTitle}</span>
                    </div>
                    <span className="text-[9px] uppercase font-black tracking-widest text-orange-400 flex items-center gap-1.5">
                      <Play className="h-3 w-3 fill-orange-400 text-orange-400 animate-pulse" /> Live Preview
                    </span>
                  </div>
                  <iframe
                    key={previewId}
                    src={`https://turbowarp.org/${previewId}/embed`}
                    className="w-full flex-grow border-none bg-slate-950"
                    sandbox={SCRATCH_EMBED_SANDBOX}
                    allow={SCRATCH_EMBED_ALLOW}
                    allowFullScreen
                    referrerPolicy="no-referrer"
                    title={previewTitle}
                    style={{ minHeight: '400px' }}
                  />
                </div>

                {/* RIGHT: Launch panel for the full editor */}
                <div className="w-full lg:w-80 bg-slate-950/40 backdrop-blur-md border-t lg:border-t-0 lg:border-l border-slate-900/80 flex flex-col p-6 gap-6 shrink-0 justify-between">
                  <div className="space-y-6">
                    {/* Create section */}
                    <div className="space-y-3">
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">🎨 Create Your Own</p>
                      <p className="text-xs leading-relaxed text-slate-400">
                        Open the full Scratch block workspace in a new tab to create custom stories, paint animations, or build games.
                      </p>
                      
                      <a
                        href="https://scratch.mit.edu/projects/editor/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-center gap-2 w-full bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold h-11 rounded-xl transition-all text-sm shadow-md shadow-orange-500/10 active:scale-95"
                      >
                        <Maximize2 className="h-4 w-4" />
                        Open Scratch Editor
                      </a>
                      
                      <a
                        href="https://turbowarp.org/editor"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-center gap-2 w-full bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 rounded-xl h-11 transition-all text-sm active:scale-95"
                      >
                        <ExternalLink className="h-4 w-4" />
                        Open TurboWarp Editor
                      </a>
                    </div>

                    {/* Starter projects */}
                    <div className="space-y-3">
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">⭐ Starter Templates</p>
                      <div className="space-y-2">
                        {CURATED_SCRATCH_PROJECTS.map((project) => (
                          <div
                            key={project.id}
                            className={cn(
                              "flex items-center gap-2 w-full border p-3 rounded-xl transition-all group shadow-sm",
                              previewId === project.id ? 'bg-orange-500/10 border-orange-500/40' : 'bg-slate-900/50 hover:bg-slate-900 border-slate-800 hover:border-orange-500/40'
                            )}
                          >
                            <button type="button" onClick={() => setPreviewId(project.id)} className="flex-1 text-left">
                              <span className="block text-xs font-bold text-slate-200 group-hover:text-orange-400 transition-colors">{project.title}</span>
                              <span className="block text-[10px] text-slate-500 mt-0.5">{project.desc} · tap to preview</span>
                            </button>
                            <a href={`https://turbowarp.org/${project.id}/editor`} target="_blank" rel="noopener noreferrer" title="Remix in the editor" className="p-1.5 rounded-lg text-slate-400 hover:text-orange-300 hover:bg-slate-800">
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        ))}
                      </div>

                    {/* Teacher/Admin-only moderated project preview (P2A-061: prevents unmoderated embeds for minors) */}
                    {canUseCustomProject ? (
                      <div className="space-y-2 pt-2">
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">🔗 Teacher Preview (Moderated)</p>
                        <div className="flex gap-2">
                          <input
                            value={projectLink}
                            onChange={(e) => { setProjectLink(e.target.value); setLinkError(''); }}
                            onKeyDown={(e) => { if (e.key === 'Enter') openLink(); }}
                            placeholder="HTTPS Scratch link or ID"
                            className="flex-1 min-w-0 h-11 rounded-lg bg-slate-900 border border-slate-800 px-3 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-orange-500"
                          />
                          <button type="button" onClick={openLink} className="h-11 px-3 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold">Show</button>
                        </div>
                        {linkError && <p className="text-[10px] text-rose-400">{linkError}</p>}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-[11px] text-slate-300">
                        <strong className="text-orange-300">Safe Classroom Mode:</strong> Students can preview curated starter projects above. Ask your teacher to preview a custom Scratch project.
                      </div>
                    )}
                    </div>
                  </div>

                  <div className="p-4 bg-orange-500/5 border border-orange-500/10 rounded-xl">
                    <p className="text-[10px] text-orange-300 leading-relaxed flex gap-1.5 items-start font-medium">
                      <Sparkles className="h-3.5 w-3.5 text-orange-400 shrink-0 mt-0.5 animate-pulse" />
                      <span>Share your project on Scratch, then paste its link above to show it to the class.</span>
                    </p>
                  </div>
                </div>
              </div>
            </Card>
          </TabsContent>

          {/* ===== LOGIC LAB TAB ===== */}
          <TabsContent
            value="logic_lab"
            className="mt-6 data-[state=inactive]:hidden flex-grow"
          >
            <LazyLogicLabPage />
          </TabsContent>

          {/* ===== PYTHON ACADEMY TAB ===== */}
          <TabsContent
            value="python_academy"
            className="mt-6 data-[state=inactive]:hidden flex-grow"
          >
            <LazyPythonAcademyPage />
          </TabsContent>

          {/* ===== SQL LAB TAB ===== */}
          <TabsContent
            value="sql_lab"
            className="mt-6 data-[state=inactive]:hidden flex-grow"
          >
            <LazySqlLabPage />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}