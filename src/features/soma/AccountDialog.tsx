"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import * as api from "./native";
import type { Profile } from "./model";
import { theme } from "./auth/authTheme";
import { SomaAuthScreen } from "./auth/SomaAuthScreen";
import { SomaAccount } from "./auth/SomaAccount";

export function AccountDialog({ member, close, notify, children }: {
  member: Profile | null;
  close: () => void;
  notify: (message: string) => void;
  children?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useLayoutEffect(() => {
    const root = dialog.current;
    if (!root) return;
    root.showModal();
    const firstField = root.querySelector<HTMLInputElement>("input");
    const title = root.querySelector("h1");
    (window.matchMedia("(pointer: fine)").matches && firstField ? firstField : title)?.focus({ preventScroll: true });
    return () => root.close();
  }, []);

  async function signOut(all: boolean) {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await api.logout(all);
      notify(all ? "모든 기기에서 로그아웃했습니다." : "이 기기에서 로그아웃했습니다.");
    } catch {
      notify("이 기기에서 로그아웃했습니다. 네트워크 연결 후 다른 기기의 로그아웃 상태를 확인하세요.");
    }
  }

  return <dialog ref={dialog} className="soma-account-dialog" aria-label={member ? "계정 관리" : "SOMA 로그인"}
    onCancel={event => {
      event.preventDefault();
      if (!loggingOut && !dialog.current?.querySelector("[data-auth-close]:disabled")) close();
    }}>
    <div className="soma-account-page">
      {member
        ? <SomaAccount theme={theme} api={api} profile={member} onVerified={() => { /* subscribe updates the profile */ }}
            onLogout={signOut} logoutDisabled={loggingOut} onClose={close}>{children}</SomaAccount>
        : <SomaAuthScreen theme={theme} api={api} onClose={close} onSuccess={close} />}
    </div>
  </dialog>;
}
