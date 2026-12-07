"use client";

import { useEffect, useState, FormEvent } from "react";
import Link from "next/link";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  updateDoc,
  arrayUnion,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import RoleGuard from "@/components/RoleGuard";
import { DEFAULT_SKILLS, MASTERY_LABELS } from "@/lib/constants";
import {
  AttendanceRecord,
  MasteryLevel,
  MonthlyReport,
  ProgressRecord,
  StudentProfile,
  TrainingSchedule,
} from "@/types/database";

const MONTH_NAMES = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const CARD = "p-5 rounded-3xl bg-slate-900 border border-slate-800";
const LABEL = "text-[12px] font-extrabold uppercase tracking-wider";
const NAV_ON = "flex-1 flex flex-col items-center gap-1 pt-2.5 pb-3 text-[11px] font-bold text-lime-400";
const NAV_OFF = "flex-1 flex flex-col items-center gap-1 pt-2.5 pb-3 text-[11px] font-bold text-slate-400";
const PILL_ON = "px-4 py-2.5 rounded-full text-sm font-extrabold bg-lime-400 text-slate-950";
const PILL_OFF = "px-4 py-2.5 rounded-full text-sm font-extrabold bg-slate-900 text-white border border-slate-800";

const ICONS: Record<string, string> = {
  beranda: "M3 11l9-8 9 8v10H3z",
  progres: "M5 20V10M12 20V4M19 20v-7",
  rapor: "M7 3h8l4 4v14H7zM15 3v4h4",
  absensi: "M3 5h18v16H3zM3 10h18M8 3v4M16 3v4",
  bayar: "M2 6h20v13H2zM2 11h20",
};

const ANN_LABEL: Record<string, string> = {
  competition: "Agenda Lomba",
  training: "Info Latihan",
  general: "Info Klub",
};

type TabKey = "beranda" | "progres" | "rapor" | "absensi";

interface AnnouncementBanner {
  id: string;
  title: string;
  category: "training" | "competition" | "general";
  eventDate: string;
  content: string;
}

function todayString(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function daysUntil(dateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${dateStr}T00:00:00`);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

function formatDate(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

function NavIcon({ name }: { name: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

function Wheels({ level, small }: { level: number; small?: boolean }) {
  const size = small ? "h-4 w-4" : "h-6 w-6";
  return (
    <span className="flex items-center gap-2" aria-label={`Level ${level} dari 4`}>
      {[1, 2, 3, 4].map((n) => (
        <span
          key={n}
          className={
            n <= level
              ? `${size} rounded-full border-[3px] border-lime-400 bg-lime-400`
              : `${size} rounded-full border-[3px] border-slate-600`
          }
        />
      ))}
    </span>
  );
}

export default function ParentPortalPage() {
  const { firebaseUser, userProfile } = useAuth();
  const [children, setChildren] = useState<StudentProfile[]>([]);
  const [selectedChildId, setSelectedChildId] = useState("");
  const [loadingChildren, setLoadingChildren] = useState(true);
  const [fetchError, setFetchError] = useState("");
  const [announcements, setAnnouncements] = useState<AnnouncementBanner[]>([]);
  const [schedules, setSchedules] = useState<TrainingSchedule[]>([]);

  // State Kolom Klaim Anak
  const [claimInput, setClaimInput] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState("");
  const [claimSuccess, setClaimSuccess] = useState("");
  const [showClaimBox, setShowClaimBox] = useState(false);

  // Detail data anak terpilih
  const [reports, setReports] = useState<MonthlyReport[]>([]);
  const [progressList, setProgressList] = useState<ProgressRecord[]>([]);
  const [attendanceList, setAttendanceList] = useState<AttendanceRecord[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>("beranda");

  const fetchMyChildren = async () => {
    if (!firebaseUser) return;
    setLoadingChildren(true);
    setFetchError("");

    try {
      const [childSnap, annSnap, schedSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, "students"),
            where("parentUids", "array-contains", firebaseUser.uid)
          )
        ),
        getDocs(
          query(
            collection(db, "announcements"),
            orderBy("eventDate", "desc"),
            limit(2)
          )
        ),
        getDocs(collection(db, "schedules")),
      ]);

      const list: StudentProfile[] = [];
      childSnap.forEach((docSnap) => {
        list.push({
          id: docSnap.id,
          ...(docSnap.data() as Omit<StudentProfile, "id">),
        });
      });

      const annList: AnnouncementBanner[] = [];
      annSnap.forEach((d) => {
        annList.push({
          id: d.id,
          ...(d.data() as Omit<AnnouncementBanner, "id">),
        });
      });

      const schedList: TrainingSchedule[] = [];
      schedSnap.forEach((d) => {
        schedList.push({
          id: d.id,
          ...(d.data() as Omit<TrainingSchedule, "id">),
        });
      });

      setChildren(list);
      setAnnouncements(annList);
      setSchedules(schedList);
      if (list.length > 0 && !selectedChildId) {
        setSelectedChildId(list[0].id);
      } else if (list.length > 0 && !list.some((c) => c.id === selectedChildId)) {
        setSelectedChildId(list[0].id);
      }
    } catch (error) {
      console.error("Gagal memuat profil anak:", error);
      setFetchError(
        "Gagal membaca data anak dari database. Periksa koneksi Anda."
      );
    } finally {
      setLoadingChildren(false);
    }
  };

  useEffect(() => {
    fetchMyChildren();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser]);

  // Muat Rapor Terbit, Perkembangan Skill, dan Absensi anak terpilih
  useEffect(() => {
    async function fetchChildRecords() {
      if (!selectedChildId) return;
      setLoadingDetails(true);

      try {
        const [repSnap, progSnap, attSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, "monthlyReports"),
              where("studentId", "==", selectedChildId),
              where("status", "==", "published")
            )
          ),
          getDocs(
            query(
              collection(db, "progressRecords"),
              where("studentId", "==", selectedChildId)
            )
          ),
          getDocs(
            query(
              collection(db, "attendance"),
              where("studentId", "==", selectedChildId)
            )
          ),
        ]);

        const repList: MonthlyReport[] = [];
        repSnap.forEach((d) => {
          repList.push({
            id: d.id,
            ...(d.data() as Omit<MonthlyReport, "id">),
          });
        });
        repList.sort((a, b) => {
          if (b.year !== a.year) return b.year - a.year;
          return b.month - a.month;
        });

        const progList: ProgressRecord[] = [];
        progSnap.forEach((d) => {
          progList.push({
            id: d.id,
            ...(d.data() as Omit<ProgressRecord, "id">),
          });
        });
        progList.sort((a, b) => b.date.localeCompare(a.date));

        const attList: AttendanceRecord[] = [];
        attSnap.forEach((d) => {
          attList.push({
            id: d.id,
            ...(d.data() as Omit<AttendanceRecord, "id">),
          });
        });
        attList.sort((a, b) => b.date.localeCompare(a.date));

        setReports(repList);
        setProgressList(progList);
        setAttendanceList(attList);
      } catch (error) {
        console.error("Gagal memuat riwayat anak:", error);
      } finally {
        setLoadingDetails(false);
      }
    }

    fetchChildRecords();
  }, [selectedChildId]);

  const handleClaimStudent = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;

    const cleanCode = claimInput.trim().toUpperCase();
    if (cleanCode.length < 4) {
      setClaimError("Masukkan 6 karakter Kode Klaim yang valid.");
      return;
    }

    setClaiming(true);
    setClaimError("");
    setClaimSuccess("");

    try {
      const codeRef = doc(db, "claimCodes", cleanCode);
      const codeSnap = await getDoc(codeRef);

      if (!codeSnap.exists()) {
        setClaimError("Kode Klaim tidak ditemukan. Periksa kembali huruf dan angkanya.");
        setClaiming(false);
        return;
      }

      const codeData = codeSnap.data();

      // Periksa apakah sudah diklaim oleh ORANG LAIN (bukan user ini)
      if (codeData.isClaimed && codeData.claimedBy && codeData.claimedBy !== firebaseUser.uid) {
        setClaimError("Kode Klaim ini sudah pernah digunakan oleh akun lain.");
        setClaiming(false);
        return;
      }

      const studentId = codeData.studentId as string;

      // 1. Tautkan akun orang tua ke dokumen murid di koleksi 'students'
      await updateDoc(doc(db, "students", studentId), {
        parentUids: arrayUnion(firebaseUser.uid),
        updatedAt: serverTimestamp(),
      });

      // 2. Tandai kode klaim sudah sukses terpakai oleh user ini
      await updateDoc(codeRef, {
        isClaimed: true,
        claimedBy: firebaseUser.uid,
      });

      setClaimInput("");
      setShowClaimBox(false);
      setClaimSuccess(
        `Berhasil! Profil ananda ${codeData.studentName} kini terhubung ke dashboard.`
      );

      // Muat ulang daftar anak
      await fetchMyChildren();
      setSelectedChildId(studentId);
    } catch (error) {
      console.error("Gagal menautkan kode klaim:", error);
      setClaimError("Gagal memproses klaim anak. Periksa koneksi internet Anda.");
    } finally {
      setClaiming(false);
    }
  };

  const activeChild =
    children.find((c) => c.id === selectedChildId) || children[0];

  // Skill terbaru + penanda NAIK bila lebih tinggi dari catatan sebelumnya
  const skillRows = DEFAULT_SKILLS.map((skill) => {
    const records = progressList.filter((p) => p.skillId === skill.id);
    const latest = records[0];
    const previous = records[1];
    const level = (latest ? latest.masteryLevel : 1) as MasteryLevel;
    const improved = !!(
      latest &&
      previous &&
      latest.masteryLevel > previous.masteryLevel
    );
    return { ...skill, level, improved };
  });

  const avgLevel = Math.min(
    4,
    Math.max(
      1,
      Math.round(
        skillRows.reduce((sum, r) => sum + r.level, 0) /
          Math.max(1, skillRows.length)
      )
    )
  );

  const latestNoteRecord = progressList[0];

  // Kehadiran bulan ini
  const monthPrefix = todayString().slice(0, 7);
  const monthAtt = attendanceList.filter((a) => a.date.startsWith(monthPrefix));
  const monthPresent = monthAtt.filter((a) => a.status === "present").length;
  const attPercent =
    monthAtt.length > 0 ? Math.round((monthPresent / monthAtt.length) * 100) : 0;

  // Latihan berikutnya
  const todayStr = todayString();
  const nextSession = schedules
    .filter((s) => s.date >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const nextDays = nextSession ? daysUntil(nextSession.date) : 0;

  const tabs: { key: TabKey; label: string }[] = [
    { key: "beranda", label: "Beranda" },
    { key: "progres", label: "Progres" },
    { key: "rapor", label: "Rapor" },
    { key: "absensi", label: "Absensi" },
  ];

  return (
    <RoleGuard allowedRoles={["parent"]}>
      <div className="min-h-[88vh] bg-slate-950 text-white pb-28">
        <div className="max-w-xl mx-auto px-5 pt-7 space-y-4">
          {/* Sapaan */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-400">
                Portal Orang Tua
              </p>
              <h1 className="text-3xl font-black tracking-tight mt-0.5">
                Halo, {userProfile?.name || "Wali Murid"}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowClaimBox(!showClaimBox);
                setClaimError("");
                setClaimSuccess("");
              }}
              className="shrink-0 mt-1 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-extrabold text-lime-400"
            >
              {showClaimBox ? "Tutup" : "+ Kode Klaim"}
            </button>
          </div>

          {/* Kolom Klaim Anak */}
          {showClaimBox && (
            <div className={`${CARD} border-lime-400 space-y-3`}>
              <div>
                <h2 className="text-lg font-black">Masukkan Kode Klaim</h2>
                <p className="text-sm text-slate-400 mt-0.5">
                  Ketik kode dari Admin klub untuk menghubungkan profil anak Anda.
                </p>
              </div>

              {claimError && (
                <div className="p-3 rounded-xl bg-red-950 border border-red-800 text-sm text-red-200 font-medium">
                  {claimError}
                </div>
              )}

              <form onSubmit={handleClaimStudent} className="flex flex-col gap-3">
                <input
                  type="text"
                  maxLength={8}
                  required
                  value={claimInput}
                  onChange={(e) => setClaimInput(e.target.value.toUpperCase())}
                  placeholder="CONTOH: VIP8K2"
                  className="px-4 py-3.5 rounded-xl bg-slate-950 border border-slate-700 font-mono text-base font-black tracking-widest uppercase text-white focus:outline-none focus:ring-2 focus:ring-lime-400"
                />
                <button
                  type="submit"
                  disabled={claiming}
                  className="py-3.5 rounded-xl bg-lime-400 text-slate-950 font-extrabold text-sm disabled:opacity-60"
                >
                  {claiming ? "Memverifikasi..." : "Klaim & Masuk Dashboard"}
                </button>
              </form>
            </div>
          )}

          {fetchError && (
            <div className="p-4 rounded-2xl bg-red-950 border border-red-800 text-red-200 text-sm font-medium flex items-center justify-between gap-3">
              <span>{fetchError}</span>
              <button
                type="button"
                onClick={fetchMyChildren}
                className="px-3 py-2 rounded-lg bg-red-700 text-white text-xs font-bold shrink-0"
              >
                Coba Lagi
              </button>
            </div>
          )}

          {claimSuccess && (
            <div className="p-4 rounded-2xl bg-lime-400 text-slate-950 text-sm font-bold">
              ✓ {claimSuccess}
            </div>
          )}

          {loadingChildren ? (
            <div className={`${CARD} text-center text-sm text-slate-400`}>
              Memuat profil anak yang terhubung...
            </div>
          ) : children.length === 0 ? (
            <div className={`${CARD} space-y-3`}>
              <h2 className="text-xl font-black">Belum Ada Data Anak</h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Masukkan kode klaim yang dikirim Admin klub untuk menghubungkan profil anak ke akun ini.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setShowClaimBox(true)}
                  className="px-5 py-3 rounded-xl bg-lime-400 text-slate-950 font-extrabold text-sm"
                >
                  + Masukkan Kode Klaim
                </button>
                <button
                  type="button"
                  onClick={fetchMyChildren}
                  className="px-5 py-3 rounded-xl bg-slate-800 text-white font-extrabold text-sm"
                >
                  Muat Ulang
                </button>
              </div>
            </div>
          ) : (
            activeChild && (
              <>
                {children.length > 1 && (
                  <div className="flex flex-wrap gap-2">
                    {children.map((child) => (
                      <button
                        key={child.id}
                        type="button"
                        onClick={() => setSelectedChildId(child.id)}
                        className={child.id === activeChild.id ? PILL_ON : PILL_OFF}
                      >
                        {child.fullName}
                      </button>
                    ))}
                  </div>
                )}

                {loadingDetails ? (
                  <div className={`${CARD} text-center text-sm text-slate-400`}>
                    Memuat catatan perkembangan anak...
                  </div>
                ) : activeTab === "beranda" ? (
                  <div className="space-y-4">
                    {/* Pengumuman */}
                    {announcements.map((ann) => (
                      <div key={ann.id} className="p-4 rounded-2xl bg-slate-900 border border-cyan-400/40">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-cyan-400 text-slate-950 uppercase">
                            {ANN_LABEL[ann.category] || "Info Klub"}
                          </span>
                          <span className="text-xs text-slate-400">{ann.eventDate}</span>
                        </div>
                        <p className="text-sm font-black mt-1.5">{ann.title}</p>
                        <p className="text-sm text-slate-300 mt-0.5">{ann.content}</p>
                      </div>
                    ))}

                    {/* Latihan berikutnya */}
                    <div className={`${CARD} space-y-1.5`}>
                      <span className={`${LABEL} text-cyan-400`}>Latihan berikutnya</span>
                      {nextSession ? (
                        <>
                          <p className="text-2xl font-black">{formatDate(nextSession.date)}</p>
                          <p className="text-sm text-slate-400">
                            {nextSession.startTime}–{nextSession.endTime} · {nextSession.location}
                          </p>
                          <span className="inline-block mt-2 px-3 py-1.5 rounded-full bg-cyan-400 text-slate-950 text-xs font-extrabold">
                            {nextDays === 0 ? "Hari ini" : nextDays === 1 ? "Besok" : `${nextDays} hari lagi`}
                          </span>
                        </>
                      ) : (
                        <p className="text-sm text-slate-400">
                          Belum ada jadwal latihan berikutnya.
                        </p>
                      )}
                    </div>

                    {/* Kartu anak */}
                    <div className={`${CARD} space-y-3`}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h2 className="text-2xl font-black">{activeChild.fullName}</h2>
                          <p className="text-sm text-slate-400">
                            {activeChild.level} · {activeChild.coachName || "Tim Coach"}
                          </p>
                        </div>
                        <span
                          className={
                            activeChild.status === "active"
                              ? "text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-lime-400 text-slate-950"
                              : "text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-amber-400 text-slate-950"
                          }
                        >
                          {activeChild.status === "active" ? "AKTIF" : "MENUNGGU"}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <Wheels level={avgLevel} />
                        <span className="text-sm text-slate-400">
                          Penguasaan skill {avgLevel} dari 4
                        </span>
                      </div>

                      <div>
                        <div className="h-2 rounded-full bg-slate-800">
                          <div className="h-2 rounded-full bg-lime-400" style={{ width: `${attPercent}%` }} />
                        </div>
                        <p className="text-sm text-slate-400 mt-2">
                          {monthAtt.length > 0
                            ? `Kehadiran bulan ini: ${monthPresent} dari ${monthAtt.length} sesi`
                            : "Belum ada catatan kehadiran bulan ini."}
                        </p>
                      </div>
                    </div>

                    {activeChild.status !== "active" && (
                      <div className="p-4 rounded-2xl bg-amber-400 text-slate-950 flex flex-col gap-2">
                        <span className="text-sm font-bold">
                          Keanggotaan menunggu verifikasi pembayaran pendaftaran.
                        </span>
                        <Link href="/parent/payment" className="text-sm font-black underline">
                          Kirim Konfirmasi Transfer →
                        </Link>
                      </div>
                    )}

                    {/* Catatan coach */}
                    {latestNoteRecord && (
                      <div className={`${CARD} space-y-2`}>
                        <span className={`${LABEL} text-slate-400`}>
                          Catatan coach · {latestNoteRecord.date}
                        </span>
                        <p className="text-base leading-relaxed">
                          &ldquo;{latestNoteRecord.notes || "Anak mengikuti sesi latihan dengan baik."}&rdquo;
                        </p>
                        {latestNoteRecord.nextRecommendation && (
                          <p className="text-sm text-lime-400">
                            <strong>Fokus berikutnya:</strong> {latestNoteRecord.nextRecommendation}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ) : activeTab === "progres" ? (
                  <div className="space-y-3">
                    <h2 className="text-2xl font-black">Progres {activeChild.fullName}</h2>
                    <div className="px-5 rounded-3xl bg-slate-900 border border-slate-800">
                      {skillRows.map((row) => {
                        const badge = MASTERY_LABELS[row.level];
                        return (
                          <div key={row.id} className="flex items-center justify-between gap-3 py-3.5 border-b border-slate-800 last:border-b-0">
                            <div>
                              <p className="text-base font-bold">
                                {row.name}
                                {row.improved && (
                                  <span className="ml-2 align-middle text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-cyan-400 text-slate-950">
                                    NAIK
                                  </span>
                                )}
                              </p>
                              <p className="text-xs text-slate-400 mt-0.5">{badge.label}</p>
                            </div>
                            <Wheels level={row.level} small />
                          </div>
                        );
                      })}
                    </div>
                    {latestNoteRecord?.nextRecommendation && (
                      <div className={`${CARD} space-y-1`}>
                        <span className={`${LABEL} text-lime-400`}>Fokus berikutnya</span>
                        <p className="text-base leading-relaxed">{latestNoteRecord.nextRecommendation}</p>
                      </div>
                    )}
                  </div>
                ) : activeTab === "rapor" ? (
                  <div className="space-y-3">
                    <h2 className="text-2xl font-black">Rapor Bulanan</h2>
                    {reports.length === 0 ? (
                      <div className={`${CARD} space-y-1`}>
                        <p className="font-bold">Belum ada rapor yang diterbitkan</p>
                        <p className="text-sm text-slate-400">
                          Rapor muncul di sini setelah Coach dan Admin menerbitkannya di akhir bulan.
                        </p>
                      </div>
                    ) : (
                      reports.map((rep) => (
                        <div key={rep.id} className={`${CARD} space-y-3`}>
                          <div>
                            <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded bg-lime-400 text-slate-950">
                              RAPOR RESMI
                            </span>
                            <h3 className="text-lg font-black mt-2">
                              Evaluasi {MONTH_NAMES[rep.month - 1]} {rep.year}
                            </h3>
                            <p className="text-sm text-slate-400 mt-1">
                              Hadir {rep.presentCount} dari {rep.totalSessions} sesi · {rep.masteredSkills?.length || 0} skill dikuasai
                            </p>
                          </div>
                          <Link
                            href={`/parent/report/${rep.id}`}
                            className="block text-center py-3 rounded-xl bg-lime-400 text-slate-950 font-extrabold text-sm"
                          >
                            Buka Detail Rapor →
                          </Link>
                        </div>
                      ))
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <h2 className="text-2xl font-black">Absensi</h2>
                    {attendanceList.length === 0 ? (
                      <div className={`${CARD} text-sm text-slate-400`}>
                        Belum ada catatan kehadiran latihan yang tersimpan.
                      </div>
                    ) : (
                      attendanceList.map((att) => (
                        <div key={att.id} className={`${CARD} flex items-start justify-between gap-3`}>
                          <div>
                            <p className="text-base font-black">{formatDate(att.date)}</p>
                            {att.notes && (
                              <p className="text-sm text-slate-400 mt-1 leading-relaxed">{att.notes}</p>
                            )}
                          </div>
                          <span
                            className={
                              att.status === "present"
                                ? "shrink-0 text-[11px] font-extrabold px-3 py-1 rounded-full bg-lime-400 text-slate-950"
                                : att.status === "excused"
                                ? "shrink-0 text-[11px] font-extrabold px-3 py-1 rounded-full bg-amber-400 text-slate-950"
                                : "shrink-0 text-[11px] font-extrabold px-3 py-1 rounded-full bg-red-500 text-slate-950"
                            }
                          >
                            {att.status === "present" ? "HADIR" : att.status === "excused" ? "IZIN" : "TIDAK HADIR"}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </>
            )
          )}
        </div>

        {/* Menu bawah */}
        <nav className="fixed inset-x-0 bottom-0 z-30 bg-slate-900 border-t border-slate-800">
          <div className="max-w-xl mx-auto flex">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={activeTab === t.key ? NAV_ON : NAV_OFF}
              >
                <NavIcon name={t.key} />
                {t.label}
              </button>
            ))}
            <Link href="/parent/payment" className={NAV_OFF}>
              <NavIcon name="bayar" />
              Bayar
            </Link>
          </div>
        </nav>
      </div>
    </RoleGuard>
  );
}
