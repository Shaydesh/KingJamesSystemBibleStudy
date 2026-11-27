import InstallPrompt from "../../pages/InstallPrompt";
import styles from "./Header.module.css";
import { RefObject } from "react";

const Header = ({ onToggleSidebar, isSidebarOpen, menuButtonRef }: {
  onToggleSidebar: () => void;
  isSidebarOpen: boolean;
  menuButtonRef: RefObject<HTMLButtonElement>;
}) => (
  <div className={styles.header}>
    <button ref={menuButtonRef} type="button" onClick={onToggleSidebar}
      aria-label="Open navigation menu" aria-expanded={isSidebarOpen}
      aria-controls="navigation-drawer" className={styles.hamburgerIcon}>
      &#9776;
    </button>
    <h1 className={styles.appTitle}>System Bible Study</h1>
    <InstallPrompt />
    <div id="book-offline-action" data-offline-preview={import.meta.env.DEV}
      className={styles.bookAction} />
  </div>
);

export default Header;
