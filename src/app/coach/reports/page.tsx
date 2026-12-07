"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  collection,
  getDocs,
  doc,
  getDoc,
  setDoc,
  query,
  where,
  orderBy,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import RoleGuard from "@/components/RoleGuard";
import { DEFAULT_SKILLS, MASTERY_LABELS } from "@/lib/constants";
import {
  MasteryLevel,
  MonthlyReport,
  ProgressRecord,
  ReportSkillItem,
  ReportStatus,
  StudentProfile,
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

const SELECT_CLASS = "w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold bg-white";
const NUMBER_CLASS = "w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold";
const TEXT_CLASS = "w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm";
const LEVEL_ON = "px-2.5 py-1.5 rounded-lg text-xs font-extrabold border transition-colors bg-slate-900 text-lime-400 border-slate-900";
const LEVEL_OFF = "px-2.5 py-1.5 rounded-lg text-xs font-extrabold border transition-colors bg-white text-slate-600 border-slate-200";

function todayString(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function statusBadgeClass(status: ReportStatus | "new"): string {
  if (status === "published") return "text-xs font-extrabold px-3 py-1 rounded-full bg-lime-400 text-slate-950";
  if (status === "draft") return "text-xs font-extrabold px-3 py-1 rounded-full bg-amber-100 text-amber-900";
  return "text-xs font-extrabold px-3 py-1 rounded-full bg-slate-100 text-slate-600";
}

function statusBadgeLabel(status: ReportStatus | "new"): string {
  if (status === "published") return "TERBIT (PUBLISHED)";
  if (status === "draft") return "DRAFT TERSIMPAN";
  return "BELUM DIBUAT";
}

export default function CoachReportsPage() {
  const { firebaseUser, userProfile } = useAuth();
  const now = new Date();

  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [month, setMonth] = useState<number>(now.getMonth() + 1);
  const [year, setYear] = useState<number>(now.getFullYear());

  // Isi formulir rapor
  const [presentCount, setPresentCount] = useState<number>(0);
  const [totalSessions, setTotalSessions] = useState<number>(4);
  const [skillLevels, setSkillLevels] = useState<Record<string, MasteryLevel>>(
    {}
  );
  const [coachNotes, setCoachNotes] = useState("");
  const [nextRecommendation, setNextRecommendation] = useState("");
  const [currentReportStatus, setCurrentReportStatus] = useState<
    ReportStatus | "new"
  >("new");

  const [monthReports, setMonthReports] = useState<MonthlyReport[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [loadingForm, setLoadingForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState("");

  const isAdmin = userProfile?.role === "admin";

  // Muat daftar murid
  useEffect(() => {
    async function loadStudents() {
      try {
        const snap = await getDocs(
          query(collection(db, "students"), orderBy("fullName", "asc"))
        );
        const list: StudentProfile[] = [];
        snap.forEach((d) => {
          list.push({
            id: d.id,
            ...(d.data() as Omit<StudentProfile, "id">),
          });
        });
        setStudents(list);
        if (list.length > 0) {
          setSelectedStudentId(list[0].id);
        }
      } catch (error) {
        console.error("Gagal memuat murid:", error);
      } finally {
        setLoadingInit(false);
      }
    }

    loadStudents();
  }, []);

  // Muat daftar semua rapor pada bulan & tahun terpilih
  const loadMonthlyOverview = async (targetMonth: number, targetYear: number) => {
    try {
      const q = query(
        collection(db, "monthlyReports"),
        where("year", "==", targetYear)
      );
      const snap = await getDocs(q);
      const list: MonthlyReport[] = [];
      snap.forEach((d) => {
        const data = d.data() as Omit<MonthlyReport, "id">;
        if (data.month === targetMonth) {
          list.push({ id: d.id, ...data });
        }
      });
      setMonthReports(list);
    } catch (error) {
      console.error("Gagal memuat rekap rapor bulan ini:", error);
    }
  };

  // Muat atau hitung otomatis data rapor murid untuk bulan & tahun terpilih
  useEffect(() => {
    async function prepareReportForm() {
      if (!selectedStudentId) return;
      setLoadingForm(true);
      setFeedbackMsg("");

      const paddedMonth = String(month).padStart(2, "0");
      const monthPrefix = `${year}-${paddedMonth}`;
      const reportId = `${monthPrefix}_${selectedStudentId}`;

      try {
        await loadMonthlyOverview(month, year);

        const existingSnap = await getDoc(doc(db, "monthlyReports", reportId));
        if (existingSnap.exists()) {
          const data = existingSnap.data() as MonthlyReport;
          setPresentCount(data.presentCount);
          setTotalSessions(data.totalSessions);
          setCoachNotes(data.coachNotes || "");
          setNextRecommendation(data.nextRecommendation || "");
          setCurrentReportStatus(data.status);

          const mapFromReport: Record<string, MasteryLevel> = {};
          DEFAULT_SKILLS.forEach((s) => {
            const item = data.skillSummary?.find((i) => i.skillId === s.id);
            mapFromReport[s.id] = item ? item.masteryLevel : 1;
          });
          setSkillLevels(mapFromReport);
        } else {
          // Hitung otomatis kehadiran & ambil skor evaluasi skill terakhir
          const [attSnap, progSnap] = await Promise.all([
            getDocs(
              query(
                collection(db, "attendance"),
                where("studentId", "==", selectedStudentId)
              )
            ),
            getDocs(
              query(
                collection(db, "progressRecords"),
                where("studentId", "==", selectedStudentId)
              )
            ),
          ]);

          let present = 0;
          let sessions = 0;
          attSnap.forEach((d) => {
            const att = d.data();
            if (typeof att.date === "string" && att.date.startsWith(monthPrefix)) {
              sessions += 1;
              if (att.status === "present") present += 1;
            }
          });

          const records: ProgressRecord[] = [];
          progSnap.forEach((d) => {
            records.push({
              id: d.id,
              ...(d.data() as Omit<ProgressRecord, "id">),
            });
          });
          records.sort((a, b) => b.date.localeCompare(a.date));

          const autoSkillMap: Record<string, MasteryLevel> = {};
          DEFAULT_SKILLS.forEach((s) => {
            const found = records.find((r) => r.skillId === s.id);
            autoSkillMap[s.id] = found ? found.masteryLevel : 1;
          });

          setPresentCount(present);
          setTotalSessions(sessions > 0 ? sessions : 4);
          setSkillLevels(autoSkillMap);
          setCoachNotes(records[0]?.notes || "");
          setNextRecommendation(records[0]?.nextRecommendation || "");
          setCurrentReportStatus("new");
        }
      } catch (error) {
        console.error("Gagal menyiapkan rapor:", error);
      } finally {
        setLoadingForm(false);
      }
    }

    prepareReportForm();
  }, [selectedStudentId, month, year]);

  const handleSaveReport = async (targetStatus: ReportStatus) => {
    const student = students.find((s) => s.id === selectedStudentId);
    if (!student || !firebaseUser) return;

    setSaving(true);
    setFeedbackMsg("");

    try {
      const paddedMonth = String(month).padStart(2, "0");
      const reportId = `${year}-${paddedMonth}_${student.id}`;

      const skillSummary: ReportSkillItem[] = DEFAULT_SKILLS.map((s) => ({
        skillId: s.id,
        skillName: s.name,
        masteryLevel: skillLevels[s.id] || 1,
      }));

      const masteredSkills = skillSummary
        .filter((s) => s.masteryLevel === 4)
        .map((s) => s.skillName);

      const developingSkills = skillSummary
        .filter((s) => s.masteryLevel === 2 || s.masteryLevel === 3)
        .map((s) => s.skillName);

      const payload: Record<string, unknown> = {
        studentId: student.id,
        studentName: student.fullName,
        studentCode: student.studentCode,
        level: student.level,
        coachId: firebaseUser.uid,
        coachName: userProfile?.name || student.coachName || "Coach VIP",
        month,
        year,
        presentCount: Number(presentCount) || 0,
        totalSessions: Number(totalSessions) || 4,
        skillSummary,
        masteredSkills,
        developingSkills,
        coachNotes: coachNotes.trim(),
        nextRecommendation: nextRecommendation.trim(),
        status: targetStatus,
        createdAt: serverTimestamp(),
      };

      if (targetStatus === "published") {
        payload.publishedAt = serverTimestamp();
        payload.publishedBy = userProfile?.name || "Admin VIP";
      }

      await setDoc(doc(db, "monthlyReports", reportId), payload, {
        merge: true,
      });

      // Saat diterbitkan, perbarui juga catatan progres 8 skill
      // supaya tab "Progres 8 Skill" di portal orang tua ikut berubah.
      if (targetStatus === "published") {
        const today = todayString();
        await Promise.all(
          skillSummary.map((s) =>
            setDoc(
              doc(db, "progressRecords", `${today}_${student.id}_${s.skillId}`),
              {
                studentId: student.id,
                studentName: student.fullName,
                skillId: s.skillId,
                skillName: s.skillName,
                masteryLevel: s.masteryLevel,
                date: today,
                notes: coachNotes.trim(),
                nextRecommendation: nextRecommendation.trim(),
                coachId: firebaseUser.uid,
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            )
          )
        );
      }

      setCurrentReportStatus(targetStatus);
      await loadMonthlyOverview(month, year);

      setFeedbackMsg(
        targetStatus === "published"
          ? `✓ Rapor ${MONTH_NAMES[month - 1]} ${year} untuk ${student.fullName} resmi DITERBITKAN, progres 8 skill ikut diperbarui.`
          : `✓ Draft rapor ${MONTH_NAMES[month - 1]} ${year} untuk ${student.fullName} berhasil disimpan.`
      );
    } catch (error) {
      console.error("Gagal menyimpan rapor:", error);
      alert("Gagal menyimpan rapor bulanan. Periksa koneksi Anda.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <RoleGuard allowedRoles={["coach", "admin"]}>
      <div className="min-h-[85vh] bg-slate-50 pb-16">
        {/* Header */}
        <div className="bg-slate-900 text-white border-b border-slate-800">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-7">
            <Link
              href={isAdmin ? "/admin" : "/coach"}
              className="text-xs font-bold text-lime-400 hover:underline"
            >
              ← Kembali ke Dashboard
            </Link>
            <h1 className="text-2xl sm:text-3xl font-black mt-3">
              Rapor Perkembangan Bulanan
            </h1>
            <p className="text-sm text-slate-300 mt-1">
              Susun evaluasi bulanan otomatis dari data kehadiran &amp; progres
              skill murid.
            </p>
          </div>
        </div>

        <div className="max-w-4xl mx-auto px-4 sm:px-6 mt-6 space-y-6">
          {loadingInit ? (
            <div className="p-8 rounded-2xl bg-white border border-slate-200 text-center text-sm text-slate-500">
              Memuat data murid...
            </div>
          ) : students.length === 0 ? (
            <div className="p-6 rounded-2xl bg-white border border-slate-200 text-sm text-slate-600">
              Belum ada data murid terdaftar di sistem.
            </div>
          ) : (
            <>
              {/* Filter Murid, Bulan, Tahun */}
              <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Murid
                  </label>
                  <select
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className={SELECT_CLASS}
                  >
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} ({s.studentCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Bulan
                  </label>
                  <select
                    value={month}
                    onChange={(e) => setMonth(Number(e.target.value))}
                    className={SELECT_CLASS}
                  >
                    {MONTH_NAMES.map((mName, index) => (
                      <option key={mName} value={index + 1}>
                        {mName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Tahun
                  </label>
                  <input
                    type="number"
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                    className={NUMBER_CLASS}
                  />
                </div>
              </div>

              {feedbackMsg && (
                <div className="p-4 rounded-xl bg-lime-100 border border-lime-400 text-slate-950 text-sm font-bold">
                  {feedbackMsg}
                </div>
              )}

              {/* Form Editor Rapor */}
              <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-lg font-black text-slate-900">
                      Lembar Rapor {MONTH_NAMES[month - 1]} {year}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {loadingForm
                        ? "Menarik rekap absensi & skor skill..."
                        : "Periksa skor penguasaan dan catatan evaluasi sebelum disimpan."}
                    </p>
                  </div>

                  <span className={statusBadgeClass(currentReportStatus)}>
                    {statusBadgeLabel(currentReportStatus)}
                  </span>
                </div>

                {/* Rekap Kehadiran */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Jumlah Hadir (Sesi)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={presentCount}
                      onChange={(e) => setPresentCount(Number(e.target.value))}
                      className={NUMBER_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Total Sesi Latihan Bulan Ini
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={totalSessions}
                      onChange={(e) => setTotalSessions(Number(e.target.value))}
                      className={NUMBER_CLASS}
                    />
                  </div>
                </div>

                {/* Tabel Skor 8 Skill */}
                <div className="space-y-2.5">
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Capaian 8 Materi Keterampilan
                  </label>
                  {DEFAULT_SKILLS.map((skill) => {
                    const currentLvl = skillLevels[skill.id] || 1;
                    return (
                      <div
                        key={skill.id}
                        className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <span className="text-sm font-bold text-slate-900">
                          {skill.order}. {skill.name}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {([1, 2, 3, 4] as MasteryLevel[]).map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() =>
                                setSkillLevels((prev) => ({
                                  ...prev,
                                  [skill.id]: lvl,
                                }))
                              }
                              className={currentLvl === lvl ? LEVEL_ON : LEVEL_OFF}
                            >
                              {lvl}. {MASTERY_LABELS[lvl].shortLabel}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Catatan Bulanan */}
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Ringkasan Evaluasi &amp; Motivasi Coach
                    </label>
                    <textarea
                      rows={3}
                      value={coachNotes}
                      onChange={(e) => setCoachNotes(e.target.value)}
                      placeholder="Tuliskan perkembangan sikap, keberanian, dan teknik anak selama bulan ini..."
                      className={TEXT_CLASS}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Target &amp; Rekomendasi Bulan Berikutnya
                    </label>
                    <input
                      type="text"
                      value={nextRecommendation}
                      onChange={(e) => setNextRecommendation(e.target.value)}
                      placeholder="Contoh: Memantapkan T-Stop dan mulai pengenalan Cross Over"
                      className={TEXT_CLASS}
                    />
                  </div>
                </div>

                {/* Tombol Simpan Draft & Publish */}
                <div className="pt-2 flex flex-col sm:flex-row gap-3">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveReport("draft")}
                    className="flex-1 py-3.5 px-5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-900 font-extrabold text-sm transition-colors disabled:opacity-60"
                  >
                    {saving ? "Memproses..." : "Simpan sebagai Draft"}
                  </button>

                  {isAdmin && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveReport("published")}
                      className="flex-1 py-3.5 px-5 rounded-xl bg-lime-400 hover:bg-lime-300 text-slate-950 font-black text-sm shadow-sm transition-colors disabled:opacity-60"
                    >
                      {saving
                        ? "Menerbitkan..."
                        : "Terbitkan ke Portal Wali (Publish)"}
                    </button>
                  )}
                </div>

                {!isAdmin && (
                  <p className="text-xs text-slate-500">
                    * Draft rapor yang Anda simpan akan ditinjau dan diterbitkan
                    oleh Admin ke akun orang tua.
                  </p>
                )}
              </div>

              {/* Daftar Status Rapor Bulan Ini */}
              {monthReports.length > 0 && (
                <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3">
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Daftar Rapor Bulan {MONTH_NAMES[month - 1]} {year} (
                    {monthReports.length})
                  </h3>
                  <div className="divide-y divide-slate-100">
                    {monthReports.map((rep) => (
                      <div
                        key={rep.id}
                        className="py-3 flex items-center justify-between gap-2 text-sm"
                      >
                        <div>
                          <p className="font-bold text-slate-900">
                            {rep.studentName}
                          </p>
                          <p className="text-xs text-slate-500">
                            Hadir: {rep.presentCount}/{rep.totalSessions} sesi
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedStudentId(rep.studentId)}
                          className={statusBadgeClass(rep.status)}
                        >
                          {rep.status === "published" ? "TERBIT" : "DRAFT"} •
                          Buka
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </RoleGuard>
  );
}
