import Link from "next/link";
export default function HomePage() {
  return <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-16">
    <div className="mb-10 inline-flex w-fit items-center gap-2 rounded-full border border-violet-400/20 bg-violet-400/10 px-3 py-1 text-xs text-violet-200"><span className="h-2 w-2 rounded-full bg-violet-400" /> MULTI-DEVICE AUDIO</div>
    <h1 className="max-w-3xl text-5xl font-semibold tracking-tight sm:text-7xl">Your devices.<br /><span className="text-violet-300">One orchestra.</span></h1>
    <p className="mt-6 max-w-xl text-lg leading-8 text-slate-400">Build a flexible sound system from the phones, laptops and speakers you already own.</p>
    <div className="mt-10 flex flex-wrap gap-4">
      <Link href="/controller" className="rounded-xl bg-violet-500 px-6 py-3 font-medium text-white hover:bg-violet-400">Create sound system</Link>
      <Link href="/receiver" className="rounded-xl border border-white/15 px-6 py-3 font-medium text-slate-200 hover:bg-white/5">Join a sound system</Link>
    </div>
    <p className="mt-16 text-sm text-slate-500">Stereo prototype · WebRTC audio · Room signaling</p>
  </main>;
}
