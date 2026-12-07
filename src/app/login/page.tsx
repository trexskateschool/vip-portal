"use client";

import { useState, useEffect, FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
} from "firebase/auth";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";

const TAB_ON = "py-3.5 text-center transition-colors bg-white text-slate-950 border-b-2 border-lime-500";
const TAB_OFF = "py-3.5 text-center transition-colors text-slate-500 hover:text-slate-800";
const INPUT = "w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-lime-500";

function mapAuthError(code?: string): string {
  switch (code) {
    case "auth/invalid-credential":
    case "auth/user-not-found":
    case "auth/wrong-password":
      return "Email atau kata sandi tidak cocok. Silakan periksa kembali.";
    case "auth/email-already-in-use":
      return "Email ini sudah terdaftar. Silakan pindah ke tab Masuk.";
    case "auth/weak-password":
      return "Kata sandi minimal terdiri dari 6 karakter.";
    case "auth/invalid-email":
      return "Format alamat email tidak valid.";
    default:
      return "Terjadi kendala saat memproses akun. Silakan coba lagi.";
  }
}

export default function LoginPage() {
  const router = useRouter();
  const { firebaseUser, loading, refreshProfile } = useAuth();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!loading && firebaseUser) {
      router.replace("/dashboard");
    }
  }, [firebaseUser, loading, router]);

  const isLogin = mode === "login";

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSubmitting(true);

    try {
      if (isLogin) {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        router.replace("/dashboard");
      } else {
        if (!name.trim()) {
          setErrorMsg("Nama lengkap orang tua/wali wajib diisi.");
          setSubmitting(false);
          return;
        }

        const cred = await createUserWithEmailAndPassword(
          auth,
          email.trim(),
          password
        );

        await updateProfile(cred.user, { displayName: name.trim() });

        await setDoc(
          doc(db, "users", cred.user.uid),
          {
            uid: cred.user.uid,
            name: name.trim(),
            email: email.trim(),
            whatsapp: whatsapp.trim(),
            role: "parent",
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        await refreshProfile();
        router.replace("/dashboard");
      }
    } catch (err: unknown) {
      const firebaseErr = err as { code?: string };
      setErrorMsg(mapAuthError(firebaseErr.code));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[85vh] bg-slate-900 px-4 py-10 flex items-center justify-center">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
        <div className="bg-slate-950 px-6 py-6 text-white">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-lime-400">
              VELOCITY INLINE PLAYERS
            </span>
            <Link href="/" className="text-xs text-slate-400 hover:text-white transition-colors">
              ← Beranda
            </Link>
          </div>
          <h1 className="text-2xl font-black mt-2">
            {isLogin ? "Masuk ke Portal" : "Daftar Akun Wali"}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            {isLogin
              ? "Akses rapor perkembangan anak, absensi, dan administrasi klub."
              : "Buat akun orang tua untuk menautkan profil murid."}
          </p>
        </div>

        <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50 text-sm font-bold">
          <button type="button" onClick={() => { setMode("login"); setErrorMsg(""); }} className={isLogin ? TAB_ON : TAB_OFF}>
            Masuk Akun
          </button>
          <button type="button" onClick={() => { setMode("register"); setErrorMsg(""); }} className={isLogin ? TAB_OFF : TAB_ON}>
            Daftar Baru
          </button>
        </div>

        <div className="p-6">
          {errorMsg && (
            <div className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-800 font-medium">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {!isLogin && (
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Nama Lengkap Wali Murid
                  </label>
                  <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Budi Santoso" className={INPUT} />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Nomor WhatsApp Aktif
                  </label>
                  <input type="tel" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="Contoh: 081234567890" className={INPUT} />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Alamat Email
              </label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nama@email.com" className={INPUT} />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Kata Sandi
              </label>
              <div className="relative">
                <input type={showPassword ? "text" : "password"} required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimal 6 karakter" className={INPUT + " pr-28"} />
                <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"} className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 text-xs font-bold text-slate-600 hover:text-slate-900">
                  {showPassword ? "Sembunyikan" : "Lihat"}
                </button>
              </div>
            </div>

            <button type="submit" disabled={submitting} className="w-full py-3.5 px-4 rounded-xl bg-lime-400 hover:bg-lime-300 text-slate-950 font-extrabold text-sm transition-colors shadow-sm disabled:opacity-60">
              {submitting ? "Memproses..." : isLogin ? "Masuk Sekarang" : "Buat Akun Orang Tua"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
