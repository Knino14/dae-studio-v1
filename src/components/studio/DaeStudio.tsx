// App shell: loads settings, keeps the iPad viewport locked, and switches between gallery and studio.
import { useEffect, useState } from "react";
import { toast, Toaster } from "sonner";
import giftAsset from "@/assets/ilustracion-pareja.webp.asset.json";
import { startAccount, useAccount } from "@/studio/account";
import { kvGet, kvSet } from "@/studio/db";
import { ensureGiftProject } from "@/studio/gift";
import { loadSettings, updateSettings, useSettings } from "@/studio/settings";
import { isStandaloneOffline } from "@/studio/offline";
import { queueSync, startSync } from "@/studio/sync";
import { AuthDialog } from "./AuthDialog";
import { Gallery } from "./Gallery";
import { Onboarding } from "./Onboarding";
import { SettingsDialog } from "./SettingsDialog";
import { SpecialGiftDialog } from "./SpecialGiftDialog";
import { StudioView } from "./StudioView";

/** iPadOS: block page pinch-zoom and snap the viewport back after the keyboard closes. */
function useViewportLock() {
  useEffect(() => {
    const stop = (e: Event) => e.preventDefault();
    const multi = (e: TouchEvent) => {
      if (e.touches.length > 1) e.preventDefault();
    };
    const restore = () => {
      const a = document.activeElement;
      const typing = a instanceof HTMLElement && (a.tagName === "INPUT" || a.tagName === "TEXTAREA");
      if (!typing) window.scrollTo(0, 0);
    };
    const onFocusOut = () => setTimeout(restore, 60);
    document.addEventListener("gesturestart", stop, { passive: false });
    document.addEventListener("gesturechange", stop, { passive: false });
    document.addEventListener("touchmove", multi, { passive: false });
    document.addEventListener("focusout", onFocusOut);
    window.visualViewport?.addEventListener("resize", restore);
    return () => {
      document.removeEventListener("gesturestart", stop);
      document.removeEventListener("gesturechange", stop);
      document.removeEventListener("touchmove", multi);
      document.removeEventListener("focusout", onFocusOut);
      window.visualViewport?.removeEventListener("resize", restore);
    };
  }, []);
}

export default function DaeStudio() {
  const standalone = isStandaloneOffline();
  const settings = useSettings();
  const { ready: accountReady, user } = useAccount();
  const [ready, setReady] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [auth, setAuth] = useState<"intro" | "plain" | null>(null);
  const [tour, setTour] = useState(false);
  const [gift, setGift] = useState<"redeem" | "revealed" | null>(null);
  const [giftBusy, setGiftBusy] = useState(false);
  const [customWallpaper, setCustomWallpaper] = useState<string | null>(null);
  useViewportLock();

  useEffect(() => {
    let alive = true;
    let objectUrl: string | null = null;
    if (settings.wallpaperSource !== "custom") {
      setCustomWallpaper(null);
      return;
    }
    void kvGet<Blob>("wallpaper")
      .then((blob) => {
        if (!alive || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setCustomWallpaper(objectUrl);
      })
      .catch(() => {
        if (alive) setCustomWallpaper(null);
      });
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [settings.wallpaperSource, settings.wallpaperRevision]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const s = await loadSettings();
      const last = await kvGet<string | null>("openProject").catch(() => null);
      if (!alive) return;
      if (last) setOpenId(last);
      if (!s.onboarded) setTour(true);
      setReady(true);
      if (!standalone) {
        startAccount();
        startSync();
      }
      void navigator.storage?.persist?.().catch(() => {});
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", settings.theme === "dark");
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", settings.theme === "dark" ? "#262626" : "#f1f1f1");
  }, [settings.theme]);

  const open = (id: string | null) => {
    setOpenId(id);
    void kvSet("openProject", id).catch(() => {});
    if (!id) setRefreshKey((k) => k + 1);
  };

  const revealGift = () => {
    updateSettings({ miyunzuUnlocked: true });
    setGift("revealed");
  };

  const redeemGift = async () => {
    if (giftBusy) return;
    setGiftBusy(true);
    try {
      const meta = await ensureGiftProject();
      setGift(null);
      open(meta.id);
      queueSync(800);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo preparar el proyecto especial");
    } finally {
      setGiftBusy(false);
    }
  };

  const finishTour = () => {
    setTour(false);
    const first = !settings.onboarded;
    updateSettings({ onboarded: true });
    if (first && !standalone && !settings.accountPrompted && accountReady && !user) setAuth("intro");
  };

  if (!ready) return <div className="size-full bg-background" />;

  const wallpaperUrl =
    settings.wallpaperSource === "miyunzu" && settings.miyunzuUnlocked
      ? giftAsset.url
      : settings.wallpaperSource === "custom"
        ? customWallpaper
        : null;

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-background text-foreground">
      {wallpaperUrl && (
        <img
          src={wallpaperUrl}
          alt=""
          width={1080}
          height={1920}
          fetchPriority="high"
          draggable={false}
          className="pointer-events-none absolute inset-0 size-full object-cover"
          style={{ opacity: settings.wallpaperOpacity }}
        />
      )}
      {openId ? (
        <StudioView key={openId} projectId={openId} onExit={() => open(null)} onOpenSettings={() => setShowSettings(true)} />
      ) : (
        <Gallery
          refreshKey={refreshKey}
          onOpen={open}
          onOpenSettings={() => setShowSettings(true)}
          onSignIn={() => setAuth("plain")}
          onOpenGift={() => setGift("redeem")}
        />
      )}
      {showSettings && (
        <SettingsDialog
          inStudio={openId !== null}
          onClose={() => setShowSettings(false)}
          onSignIn={() => {
            setShowSettings(false);
            setAuth("plain");
          }}
          onReplayTour={() => {
            setShowSettings(false);
            setTour(true);
          }}
          onLibraryCleared={() => setRefreshKey((k) => k + 1)}
          onRedeem={revealGift}
        />
      )}
      {tour && <Onboarding onDone={finishTour} />}
      {gift && (
        <SpecialGiftDialog
          revealed={gift === "revealed"}
          busy={giftBusy}
          onReveal={revealGift}
          onOpen={() => void redeemGift()}
          onDismiss={() => setGift(null)}
        />
      )}
      {auth && (
        <AuthDialog
          intro={auth === "intro"}
          onClose={() => {
            setAuth(null);
            updateSettings({ accountPrompted: true });
          }}
        />
      )}
      <Toaster
        position="bottom-center"
        theme={settings.theme}
        toastOptions={{ style: { borderRadius: "14px" } }}
        offset={24}
      />
    </div>
  );
}
