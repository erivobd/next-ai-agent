import React from 'react';
import { createRoot } from 'react-dom/client';
import { Film, Layers3, Music2, Sparkles } from 'lucide-react';
import './index.css';

function App() {
  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="border-b border-white/10 px-5 py-4 md:px-10">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-lime-300 p-2 text-zinc-950"><Film size={22} /></div>
            <div><p className="text-lg font-bold tracking-tight">Motion Studio</p><p className="text-xs text-zinc-500">Motion graphics workspace</p></div>
          </div>
          <span className="rounded-full border border-lime-300/30 px-3 py-1 text-xs text-lime-300">FOUNDATION</span>
        </div>
      </header>
      <section className="mx-auto max-w-7xl px-5 py-12 md:px-10">
        <p className="mb-3 text-sm font-semibold text-lime-300">CREATE · ANIMATE · RENDER</p>
        <h1 className="max-w-3xl text-4xl font-bold leading-tight md:text-6xl">তোমার গল্পকে motion graphics-এ রূপ দাও।</h1>
        <p className="mt-5 max-w-2xl text-base leading-8 text-zinc-400">React, Remotion এবং GitHub Actions দিয়ে তৈরি Motion Studio-এর প্রাথমিক workspace। পরবর্তী ধাপে এখানে template browser, AI Director, timeline ও render controls যুক্ত হবে।</p>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {[
            { icon: Layers3, title: 'Template Library', desc: 'Poster collage, cinematic ও motion design presets.' },
            { icon: Music2, title: 'Audio & Story', desc: 'Script, narration এবং scene planning workspace.' },
            { icon: Sparkles, title: 'Render Pipeline', desc: 'Remotion composition থেকে MP4 render workflow.' },
          ].map(({ icon: Icon, title, desc }) => (
            <article key={title} className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
              <Icon className="mb-5 text-lime-300" size={26} />
              <h2 className="text-xl font-semibold">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-zinc-400">{desc}</p>
            </article>
          ))}
        </div>
        <div className="mt-10 rounded-2xl border border-dashed border-white/15 p-6 text-sm text-zinc-500">Studio foundation is installed. No AI analysis or production render controls are connected yet.</div>
      </section>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);