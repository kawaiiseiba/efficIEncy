import { useEffect } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { grantAdmin, isAdminCode, KeySequence } from "@/lib/admin";
import { ArrowLeft, Heart } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import { NetworkParticles } from "@/components/NetworkParticles";

const avatar = {
  url: "/images/dan_quency_villar.jpg",
};


export const Route = createFileRoute("/credits")({
  head: () => ({
    meta: [
      { title: "Credits — efficIEncy" },
      { name: "description", content: "The people behind the efficIEncy assembly line balancing prototype." },
      { property: "og:title", content: "Credits — efficIEncy" },
      { property: "og:description", content: "The people behind the efficIEncy assembly line balancing prototype." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CreditsPage,
});

function CreditsPage() {
  const router = useRouter();
  const goBack = () => {
    if (window.history.length > 1) router.history.back();
    else router.navigate({ to: "/" });
  };

  useEffect(() => {
    // Hidden admin entry: type the admin code key by key without long pauses.
    const seq = new KeySequence();
    let alive = true;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { goBack(); return; }
      if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
      const typed = seq.push(e.key, performance.now());
      void isAdminCode(typed).then((ok) => {
        if (!ok || !alive) return;
        seq.reset();
        grantAdmin();
        router.navigate({ to: "/admin" });
      });
    };
    window.addEventListener("keydown", onKey);
    return () => { alive = false; window.removeEventListener("keydown", onKey); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-6 py-12">
      <NetworkParticles />
      <main className="relative z-10 flex w-full max-w-md flex-col items-center gap-6">
        <BrandLogo />
        <section className="bento-glass flex w-full animate-[card-rise_700ms_cubic-bezier(.2,.8,.2,1)_both] flex-col items-center gap-5 rounded-2xl px-8 py-10 text-center motion-reduce:animate-none">
          <span className="bento-label">Credits</span>
          <div className="rounded-full bg-gradient-to-br from-primary/60 via-border to-bad/50 p-1">
            <img
              src={avatar.url}
              alt="Portrait of Dan Quency T. Villar"
              width={128}
              height={128}
              className="size-32 rounded-full border-4 border-card object-cover"
            />
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="text-xl font-bold tracking-tight text-foreground">Dan Quency T. Villar</h1>
            <p className="font-mono text-[11px] uppercase tracking-widest text-primary">IE Staff</p>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            This prototype was humbly put together to make line balancing a little easier for everyone on the
            floor. Thank you for using it, and for every bit of feedback that helps it grow.
          </p>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            Made with <Heart className="size-3.5 fill-bad text-bad" aria-label="love" /> for the IE team
          </p>
        </section>
        <div className="flex flex-col items-center gap-2">
          <Button variant="outline" onClick={goBack}>
            <ArrowLeft className="size-4" /> Go back
          </Button>
          <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">or press Esc</span>
        </div>
      </main>
    </div>
  );
}
