import { prisma } from "@/lib/prisma";

const stack = ["Next.js App Router", "TypeScript", "Tailwind CSS v4", "Prisma ORM", "SQLite"];

export default async function Home() {
  const userCount = await prisma.user.count();

  return (
    <main className="min-h-screen bg-zinc-950 px-6 py-16 text-zinc-50">
      <div className="mx-auto flex max-w-4xl flex-col gap-8">
        <div className="space-y-4">
          <span className="inline-flex rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-sm text-emerald-300">
            프로젝트 초기 세팅 완료
          </span>
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
            Next.js + TypeScript + Tailwind + Prisma 스타터
          </h1>
          <p className="max-w-2xl text-base leading-7 text-zinc-300 sm:text-lg">
            App Router 기반으로 구성했고, Prisma는 SQLite와 연결되어 바로 마이그레이션과 개발을 시작할 수 있습니다.
          </p>
        </div>

        <section className="grid gap-4 sm:grid-cols-2">
          {stack.map((item) => (
            <div
              key={item}
              className="rounded-2xl border border-white/10 bg-white/5 px-5 py-4 backdrop-blur"
            >
              <p className="text-sm text-zinc-400">Included</p>
              <p className="mt-1 text-lg font-medium">{item}</p>
            </div>
          ))}
        </section>

        <section className="rounded-3xl border border-white/10 bg-white/5 p-6">
          <p className="text-sm uppercase tracking-[0.2em] text-zinc-400">Prisma 상태</p>
          <p className="mt-3 text-3xl font-semibold">{userCount}</p>
          <p className="mt-2 text-zinc-300">현재 `User` 테이블에 저장된 레코드 수입니다.</p>
        </section>

        <section className="rounded-3xl border border-white/10 bg-white/5 p-6">
          <p className="text-sm uppercase tracking-[0.2em] text-zinc-400">다음 명령어</p>
          <div className="mt-4 grid gap-3 text-sm text-zinc-200">
            <code className="rounded-xl bg-black/30 px-4 py-3">npm run dev</code>
            <code className="rounded-xl bg-black/30 px-4 py-3">npm run prisma:studio</code>
            <code className="rounded-xl bg-black/30 px-4 py-3">
              npm run prisma:migrate -- --name add-models
            </code>
          </div>
        </section>
      </div>
    </main>
  );
}
