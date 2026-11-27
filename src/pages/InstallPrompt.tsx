import { useEffect, useId, useState } from "react";
import styles from "./InstallPrompt.module.css";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const InstallPrompt = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isPromptVisible, setIsPromptVisible] = useState(false);
  const [tooltipDismissed, setTooltipDismissed] = useState(false);
  const tooltipId = useId();

  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setIsPromptVisible(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();

      deferredPrompt.userChoice.then((choiceResult) => {
        if (choiceResult.outcome === "accepted") {
          console.log("User accepted the A2HS prompt");
        } else {
          console.log("User dismissed the A2HS prompt");
        }
        setDeferredPrompt(null);
        setIsPromptVisible(false);
      });
    }
  };

  if (!isPromptVisible) return null;

  return (
    <div className={styles.installControl}
      data-tooltip-dismissed={tooltipDismissed}
      onMouseEnter={() => setTooltipDismissed(false)}
      onFocus={() => setTooltipDismissed(false)}
      onKeyDown={(event) => {
        if (event.key === "Escape") setTooltipDismissed(true);
      }}
    >
      <button type="button" className={styles.installButton}
        aria-label="Install app on your device" aria-describedby={tooltipId}
        onClick={handleInstallClick}>
        <span aria-hidden="true">&#8595;</span>
      </button>
      <span id={tooltipId} role="tooltip" className={styles.tooltip}>
        Install app on your device
      </span>
    </div>
  );
};

export default InstallPrompt;
