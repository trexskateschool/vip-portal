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
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!loading && firebaseUser) {
      router.replace("/dashboard");
    }
  }, [firebaseUser, loading, router]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSubmitting(true);

    try {
      if (mode === "login") {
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
        {/* Header Kartu */}
        <div className="bg-slate-950 px-6 py-6 text-white">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-lime-400">
              VELOCITY INLINE PLAYERS
            </span>
            <Link
              href="/"
              className="text-xs text-slate-400 hover:text-white transition-colors"
            >
              ← Beranda
            </Link>
          </div>
          <h1 className="text-2xl font-black mt-2">
            {mode === "login" ? "Masuk ke Portal" : "Daftar Akun Wali"}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            {mode === "login"
              ? "Akses rapor perkembangan anak, absensi, dan administrasi klub."
              : "Buat akun orang tua untuk menautkan profil murid."}
          </p>
        </div>

        {/* Switch Tab Masuk / Daftar */}
        <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50 text-sm font-bold">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setErrorMsg("");
            }}
            className={`py-3.5 text-center transition-colors ${
