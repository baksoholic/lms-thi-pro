"""Seed LMS THI demo data. Run: cd /app/backend && python seed.py  (resets demo collections)."""
import asyncio
import io
import uuid
from datetime import date, timedelta

from reportlab.pdfgen import canvas

from lib.bootstrap import run_migrations_and_bootstrap
from lib.db import db, ensure_indexes
from models.schemas import Course, now_utc
from storage import APP_NAME, put_object

TODAY = date.today()


def d(days: int) -> str:
    return (TODAY + timedelta(days=days)).isoformat()


def mcq(prompt, options, correct, explanation=""):
    return {"id": str(uuid.uuid4()), "type": "mcq", "prompt": prompt, "options": options,
            "correct_index": correct, "explanation": explanation, "model_answer": ""}


def essay(prompt, model_answer):
    return {"id": str(uuid.uuid4()), "type": "essay", "prompt": prompt, "options": [], "correct_index": None,
            "explanation": "", "model_answer": model_answer}


def mod(title, description, video, content, quiz=None, assignment=None, minutes=20):
    return {"id": str(uuid.uuid4()), "title": title, "description": description, "video_url": video,
            "content": content, "duration_minutes": minutes, "assignment": assignment, "quiz": quiz or []}


IMG = {
    "a": "https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=900&q=70",
    "b": "https://images.unsplash.com/photo-1712249239085-2161afc54d60?auto=format&fit=crop&w=900&q=70",
    "c": "https://images.unsplash.com/photo-1587654780291-39c9404d746b?auto=format&fit=crop&w=900&q=70",
    "d": "https://images.unsplash.com/photo-1577896851231-70ef18881754?auto=format&fit=crop&w=900&q=70",
}

DIRECTORY = [
    ("THI-ADM-001", "Ustadzah Siti Rahmawati, M.Pd.", "siti.rahmawati@thi.sch.id", "SDIT", "Koordinator Pengembangan SDM", "superadmin", True, True),
    ("THI-ADM-002", "Ustadz Ahmad Fauzi, M.Pd.I.", "ahmad.fauzi@thi.sch.id", "SMPIT", "Fasilitator Pelatihan Guru", "superadmin", True, True),
    ("THI-TK-014", "Ustadzah Nur Aisyah, S.Pd.", "nur.aisyah@thi.sch.id", "TKIT", "Guru Kelas TK B", "guru", True, True),
    ("THI-TK-021", "Ustadzah Fitri Handayani, S.Pd.", "fitri.handayani@thi.sch.id", "TKIT", "Guru Pendamping TK A", "guru", True, False),
    ("THI-SD-032", "Ustadz Muhammad Rizki Pratama, S.Pd.", "rizki.pratama@thi.sch.id", "SDIT", "Wali Kelas 4", "guru", True, True),
    ("THI-SD-045", "Ustadzah Laila Nurhasanah, S.Pd.", "laila.nurhasanah@thi.sch.id", "SDIT", "Guru Tahfidz", "guru", True, True),
    ("THI-SD-050", "Ustadz Bambang Sutrisno", "bambang.sutrisno@thi.sch.id", "SDIT", "Guru PJOK (nonaktif)", "guru", False, False),
    ("THI-SMP-018", "Ustadz Hasan Basri, S.Si.", "hasan.basri@thi.sch.id", "SMPIT", "Guru IPA", "guru", True, True),
    ("THI-SMP-027", "Ustadzah Dewi Kartika, S.Pd.", "dewi.kartika@thi.sch.id", "SMPIT", "Guru Bahasa Inggris", "guru", True, False),
    ("THI-SMA-009", "Ustadz Irfan Hakim, S.Pd.", "irfan.hakim@thi.sch.id", "SMAIT", "Guru Matematika", "guru", True, True),
    ("THI-SMA-016", "Ustadzah Zahra Amalia, M.Pd.", "zahra.amalia@thi.sch.id", "SMAIT", "Wakasek Kurikulum", "guru", True, True),
]


def build_courses() -> list[dict]:
    c1 = Course(
        title="Pembelajaran Aktif & Berdiferensiasi", category="Pedagogik", units=["TKIT", "SDIT", "SMPIT", "SMAIT"],
        description="Merancang kelas yang menghargai keragaman murid: diferensiasi konten, proses, dan produk, serta asesmen formatif yang bermakna.",
        thumbnail=IMG["a"], deadline=d(30), passing_grade=75, max_attempts=3, final_duration_minutes=20,
        modules=[
            mod("Pertemuan 1 — Mengapa Murid Butuh Diferensiasi?", "Memahami keragaman kesiapan, minat, dan profil belajar murid.",
                "https://www.youtube.com/watch?v=SFnMTHhKdkw",
                "Setiap murid datang dengan kesiapan, minat, dan gaya belajar yang berbeda. Pembelajaran berdiferensiasi bukan berarti membuat 30 RPP berbeda, melainkan merespons kebutuhan belajar murid secara terencana.\n\nPoin kunci:\n• Diferensiasi konten, proses, produk, dan lingkungan belajar\n• Pemetaan kebutuhan belajar melalui asesmen diagnostik\n• Hubungan guru–murid yang hangat sebagai fondasi",
                quiz=[mcq("Unsur yang dapat didiferensiasi dalam pembelajaran adalah…", ["Hanya konten", "Konten, proses, dan produk", "Hanya nilai akhir", "Jadwal pelajaran"], 1,
                          "Tomlinson menyebut tiga unsur utama: konten, proses, dan produk."),
                      mcq("Langkah pertama sebelum mendiferensiasi pembelajaran adalah…", ["Membagi kelompok acak", "Memberi ujian sumatif", "Memetakan kebutuhan belajar murid", "Menambah PR"], 2,
                          "Pemetaan kebutuhan (asesmen diagnostik) menjadi dasar keputusan diferensiasi."),
                      essay("Jelaskan secara singkat satu contoh diferensiasi proses yang bisa Anda terapkan di kelas Anda.",
                            "Contoh: menyediakan stasiun belajar dengan tingkat bantuan berbeda (scaffolding), misalnya kelompok yang butuh bimbingan guru langsung, kelompok yang bekerja dengan lembar panduan, dan kelompok mandiri dengan tantangan lanjutan.")]),
            mod("Pertemuan 2 — Merancang RPP Berdiferensiasi", "Menyusun modul ajar yang responsif terhadap kebutuhan murid.",
                "https://www.youtube.com/watch?v=iG9CE55wbtY",
                "Modul ajar berdiferensiasi memuat tujuan yang sama untuk semua murid, namun jalur pencapaiannya beragam.\n\nLangkah:\n1. Tetapkan tujuan pembelajaran\n2. Identifikasi kebutuhan belajar murid\n3. Rancang variasi aktivitas dan produk\n4. Siapkan asesmen formatif",
                assignment={"title": "Unggah Modul Ajar Berdiferensiasi", "instructions": "Susun satu modul ajar (1 pertemuan) untuk kelas Anda yang memuat minimal dua bentuk diferensiasi. Unggah dalam format PDF/DOCX/PPTX.", "due_date": d(7)},
                quiz=[mcq("Dalam modul ajar berdiferensiasi, tujuan pembelajaran sebaiknya…", ["Berbeda total untuk tiap murid", "Sama, jalur pencapaian beragam", "Ditentukan murid sendiri", "Tidak perlu ditulis"], 1)]),
            mod("Pertemuan 3 — Asesmen Formatif yang Bermakna", "Teknik exit ticket, observasi, dan umpan balik efektif.",
                "https://vimeo.com/76979871",
                "Asesmen formatif dilakukan selama proses belajar untuk memberi umpan balik dan menyesuaikan pembelajaran.\n\nTeknik praktis: exit ticket, thumbs up/down, kuis singkat, observasi berbasis rubrik, dan refleksi murid.",
                quiz=[mcq("Tujuan utama asesmen formatif adalah…", ["Menentukan ranking", "Memberi umpan balik dan memperbaiki pembelajaran", "Mengisi rapor", "Menghukum murid"], 1)]),
        ],
        final_questions=[
            mcq("Pembelajaran berdiferensiasi berangkat dari…", ["Kurikulum yang padat", "Kebutuhan belajar murid", "Kemauan orang tua", "Jumlah buku"], 1),
            mcq("Contoh diferensiasi produk adalah…", ["Semua murid membuat esai", "Murid memilih membuat poster, video, atau esai", "Guru ceramah", "Ujian tertulis serentak"], 1),
            mcq("Exit ticket termasuk jenis asesmen…", ["Sumatif", "Formatif", "Seleksi", "Psikotes"], 1),
            mcq("Scaffolding berarti…", ["Memberi jawaban langsung", "Bantuan bertahap yang dikurangi seiring kemandirian murid", "Menghapus tugas", "Hukuman"], 1),
            mcq("Profil belajar murid mencakup…", ["Nomor induk", "Gaya dan preferensi belajar", "Alamat rumah", "Nilai UN orang tua"], 1),
        ]).model_dump()

    c2 = Course(
        title="Adab & Keteladanan Pendidik Muslim", category="Karakter & Keislaman", units=["TKIT", "SDIT", "SMPIT", "SMAIT"],
        description="Menghidupkan nilai-nilai adab, keikhlasan, dan keteladanan Rasulullah ﷺ dalam keseharian sebagai pendidik di lingkungan YPI THI.",
        thumbnail=IMG["b"], deadline=d(45), passing_grade=75, max_attempts=2, final_duration_minutes=15,
        modules=[
            mod("Pertemuan 1 — Ikhlas & Niat Mendidik", "Meluruskan niat sebagai fondasi profesi guru.",
                "https://www.youtube.com/watch?v=SFnMTHhKdkw",
                "Mendidik adalah amal jariyah. Keikhlasan menjaga semangat guru di tengah tantangan.\n\n• Niat lillahi ta'ala\n• Menjaga lisan dan sikap di depan murid\n• Kesabaran dalam membimbing",
                quiz=[mcq("Fondasi utama seorang pendidik muslim adalah…", ["Gaji", "Niat yang ikhlas", "Popularitas", "Jabatan"], 1),
                      essay("Bagaimana Anda menjaga keikhlasan ketika menghadapi murid yang sulit diatur?", "Meluruskan niat, bersabar, mendoakan murid, mencari akar masalah, dan berkomunikasi dengan orang tua secara santun.")]),
            mod("Pertemuan 2 — Keteladanan di Kelas", "Guru sebagai uswah hasanah bagi murid.",
                "https://vimeo.com/76979871",
                "Murid lebih banyak belajar dari apa yang mereka lihat. Keteladanan meliputi kedisiplinan, kejujuran, kasih sayang, dan adab berbicara.",
                assignment={"title": "Jurnal Refleksi Keteladanan", "instructions": "Tulis refleksi 1 halaman tentang praktik keteladanan yang Anda lakukan selama 1 pekan, lengkapi dengan foto kegiatan bila ada.", "due_date": d(10)}),
        ],
        final_questions=[
            mcq("Uswah hasanah berarti…", ["Hadiah terbaik", "Teladan yang baik", "Hukuman ringan", "Nilai sempurna"], 1),
            mcq("Sikap guru saat murid berbuat salah sebaiknya…", ["Mempermalukan di depan kelas", "Menegur dengan santun dan membimbing", "Membiarkan", "Melaporkan ke polisi"], 1),
            mcq("Mendidik dengan ikhlas termasuk…", ["Amal jariyah", "Kewajiban administratif saja", "Pekerjaan sampingan", "Hobi"], 0),
            mcq("Keteladanan paling efektif ditunjukkan melalui…", ["Ceramah panjang", "Perilaku sehari-hari", "Poster di dinding", "Ancaman"], 1),
        ]).model_dump()

    c3 = Course(
        title="Stimulasi Bermain & Pembelajaran Sentra", category="PAUD", units=["TKIT"],
        description="Mengelola pembelajaran sentra dan bermain bermakna untuk menstimulasi enam aspek perkembangan anak usia dini.",
        thumbnail=IMG["c"], deadline=d(21), passing_grade=75, max_attempts=3, final_duration_minutes=15,
        modules=[
            mod("Pertemuan 1 — Bermain adalah Belajar", "Prinsip bermain bermakna untuk anak usia dini.",
                "https://www.youtube.com/watch?v=iG9CE55wbtY",
                "Bermain adalah cara alami anak belajar. Guru berperan menyiapkan lingkungan, pijakan (scaffolding), dan refleksi.",
                quiz=[mcq("Pijakan sebelum main bertujuan…", ["Mengatur tempat duduk", "Menyiapkan anak memahami aturan dan ide main", "Memberi nilai", "Menghemat waktu"], 1)]),
            mod("Pertemuan 2 — Mengelola Sentra Balok & Bahan Alam", "Desain lingkungan main dan observasi perkembangan.",
                "https://vimeo.com/76979871",
                "Sentra balok melatih kemampuan matematika awal dan spasial; sentra bahan alam mengembangkan sensorik dan sains sederhana.",
                assignment={"title": "Rencana Kegiatan Sentra Mingguan", "instructions": "Unggah rencana kegiatan sentra 1 pekan beserta lembar observasinya.", "due_date": d(5)}),
        ],
        final_questions=[
            mcq("Jumlah aspek perkembangan anak dalam STPPA adalah…", ["Empat", "Enam", "Delapan", "Sepuluh"], 1),
            mcq("Sentra balok paling erat dengan stimulasi…", ["Matematika awal & spasial", "Bahasa asing", "Agama saja", "Motorik halus saja"], 0),
            mcq("Recalling setelah main bertujuan…", ["Menghukum", "Mengajak anak merefleksikan pengalaman main", "Menilai rapor", "Membersihkan kelas"], 1),
            mcq("Peran guru saat anak bermain adalah…", ["Mengarahkan penuh", "Mengamati dan memberi pijakan", "Meninggalkan kelas", "Mengerjakan administrasi"], 1),
        ]).model_dump()

    c4 = Course(
        title="Asesmen Kurikulum Merdeka Jenjang SMP–SMA", category="Kurikulum", units=["SMPIT", "SMAIT"],
        description="Menyusun asesmen diagnostik, formatif, dan sumatif yang selaras dengan Capaian Pembelajaran serta Profil Pelajar Pancasila.",
        thumbnail=IMG["d"], deadline=d(28), passing_grade=75, max_attempts=3, final_duration_minutes=20,
        modules=[
            mod("Pertemuan 1 — Capaian & Tujuan Pembelajaran", "Menurunkan CP menjadi TP dan ATP.",
                "https://www.youtube.com/watch?v=SFnMTHhKdkw",
                "Capaian Pembelajaran (CP) diturunkan menjadi Tujuan Pembelajaran (TP) dan disusun dalam Alur Tujuan Pembelajaran (ATP).",
                quiz=[mcq("ATP adalah singkatan dari…", ["Alur Tujuan Pembelajaran", "Asesmen Tahap Pertama", "Arah Tugas Pokok", "Analisis Tes Peserta"], 0),
                      essay("Sebutkan perbedaan asesmen formatif dan sumatif secara singkat.", "Formatif dilakukan selama proses untuk umpan balik dan perbaikan; sumatif dilakukan di akhir untuk mengukur ketercapaian tujuan.")]),
            mod("Pertemuan 2 — Merancang Rubrik & Asesmen Autentik", "Rubrik analitik dan holistik untuk proyek.",
                "https://vimeo.com/76979871",
                "Asesmen autentik menilai kemampuan murid dalam konteks nyata melalui proyek, portofolio, dan unjuk kerja.",
                assignment={"title": "Rubrik Asesmen Proyek", "instructions": "Unggah rubrik asesmen untuk satu proyek mata pelajaran Anda.", "due_date": d(9)}),
        ],
        final_questions=[
            mcq("Asesmen diagnostik dilakukan…", ["Di akhir semester", "Di awal pembelajaran", "Saat libur", "Tidak perlu"], 1),
            mcq("Rubrik analitik menilai…", ["Satu skor global", "Setiap kriteria secara terpisah", "Kehadiran saja", "Kerapian saja"], 1),
            mcq("Contoh asesmen autentik adalah…", ["Proyek membuat produk nyata", "Menyalin buku", "Soal benar-salah saja", "Absensi"], 0),
            mcq("CP dalam Kurikulum Merdeka disusun per…", ["Minggu", "Fase", "Hari", "Jam pelajaran"], 1),
            mcq("Umpan balik efektif bersifat…", ["Umum dan terlambat", "Spesifik dan tepat waktu", "Hanya angka", "Rahasia"], 1),
        ]).model_dump()
    return [c1, c2, c3, c4]


def demo_pdf(title: str) -> bytes:
    buf = io.BytesIO()
    pdf = canvas.Canvas(buf)
    pdf.setFont("Helvetica-Bold", 16)
    pdf.drawString(72, 760, "LMS THI — Contoh Berkas Tugas")
    pdf.setFont("Helvetica", 12)
    pdf.drawString(72, 730, title)
    pdf.save()
    return buf.getvalue()


async def main():
    for name in ("users", "hrms_directory", "sessions", "oauth_states", "mock_codes", "courses", "module_progress",
                 "submissions", "quiz_attempts", "final_attempts", "certificates", "activities"):
        await db[name].delete_many({})
    await ensure_indexes()

    users = {}
    for emp_id, name, email, unit, pos, role, active, provisioned in DIRECTORY:
        await db.hrms_directory.insert_one({"employee_id": emp_id, "full_name": name, "email": email, "unit": unit,
                                            "position": pos, "role": role, "is_active": active, "provisioned": provisioned})
        if provisioned:
            uid = str(uuid.uuid4())
            users[emp_id] = {"id": uid, "employee_id": emp_id, "full_name": name, "email": email, "unit": unit,
                             "position": pos, "role": role, "is_active": active, "created_at": now_utc(),
                             "updated_at": now_utc(), "last_login_at": now_utc() - timedelta(days=len(users))}
            await db.users.insert_one(users[emp_id].copy())

    courses = build_courses()
    for c in courses:
        await db.courses.insert_one(c.copy())
    c1, c2, c3, c4 = courses

    async def complete(emp, course, idxs):
        for i in idxs:
            await db.module_progress.insert_one({"user_id": users[emp]["id"], "course_id": course["id"],
                                                 "module_id": course["modules"][i]["id"], "completed_at": now_utc()})
            await db.activities.insert_one({"id": str(uuid.uuid4()), "user_id": users[emp]["id"], "kind": "module",
                                            "text": f"Menyelesaikan materi \"{course['modules'][i]['title']}\"",
                                            "at": now_utc() - timedelta(hours=6 * (i + 1))})

    async def submit(emp, course, idx, status, grade=None, feedback=""):
        mod_ = course["modules"][idx]
        u = users[emp]
        fname = f"{mod_['assignment']['title']} - {u['full_name'].split(',')[0]}.pdf"
        path = None
        try:
            res = put_object(f"{APP_NAME}/submissions/{u['id']}/{uuid.uuid4()}.pdf", demo_pdf(fname), "application/pdf")
            path = res["path"]
        except Exception as exc:
            print("storage upload skipped:", exc)
        await db.submissions.insert_one({
            "id": str(uuid.uuid4()), "user_id": u["id"], "course_id": course["id"], "module_id": mod_["id"],
            "storage_path": path, "file": {"filename": fname, "content_type": "application/pdf", "size": 2048,
                                           "storage": "app_storage", "drive_file_id": None, "drive_link": None},
            "note": "", "status": status, "grade": grade, "feedback": feedback,
            "submitted_at": now_utc() - timedelta(days=1), "reviewed_at": now_utc() if status != "menunggu_review" else None})
        await db.activities.insert_one({"id": str(uuid.uuid4()), "user_id": u["id"], "kind": "submission",
                                        "text": f"Mengumpulkan tugas \"{mod_['assignment']['title']}\"", "at": now_utc() - timedelta(days=1)})

    async def final(emp, course, score):
        start = now_utc() - timedelta(days=1)
        await db.final_attempts.insert_one({"id": str(uuid.uuid4()), "user_id": users[emp]["id"], "course_id": course["id"],
                                            "started_at": start, "expires_at": start + timedelta(minutes=course["final_duration_minutes"]),
                                            "submitted_at": start + timedelta(minutes=10), "score": score,
                                            "passed": score >= course["passing_grade"]})

    # Rizki (SDIT): lulus kursus 1 dengan sertifikat, sedang kursus 2
    await complete("THI-SD-032", c1, [0, 1, 2])
    await submit("THI-SD-032", c1, 1, "selesai", 88, "Modul ajar sangat runtut, diferensiasi produk jelas. Barakallahu fiik!")
    await final("THI-SD-032", c1, 80)
    await complete("THI-SD-032", c2, [0])
    u = users["THI-SD-032"]
    await db.certificates.insert_one({"id": str(uuid.uuid4()), "serial": "THI-2026-A1B2C3", "user_id": u["id"],
                                      "user_name": u["full_name"], "employee_id": u["employee_id"], "unit": u["unit"],
                                      "course_id": c1["id"], "course_title": c1["title"], "score": 80, "issued_at": now_utc()})
    # Nur Aisyah (TKIT)
    await complete("THI-TK-014", c1, [0])
    await complete("THI-TK-014", c3, [0, 1])
    await submit("THI-TK-014", c3, 1, "menunggu_review")
    # Hasan (SMPIT)
    await complete("THI-SMP-018", c1, [0, 1])
    await submit("THI-SMP-018", c1, 1, "perlu_revisi", 65, "Mohon tambahkan diferensiasi proses dan lembar asesmen formatif.")
    # Irfan (SMAIT)
    await complete("THI-SMA-009", c4, [0])
    await submit("THI-SMA-009", c4, 1, "menunggu_review")
    # Zahra (SMAIT): semua materi kursus 2 selesai, tugas selesai, tes 1x gagal
    await complete("THI-SMA-016", c2, [0, 1])
    await submit("THI-SMA-016", c2, 1, "selesai", 92, "Refleksi yang menyentuh dan konkret.")
    await final("THI-SMA-016", c2, 50)
    # Laila (SDIT)
    await complete("THI-SD-045", c1, [0])
    await db.quiz_attempts.insert_one({"id": str(uuid.uuid4()), "user_id": users["THI-SD-045"]["id"], "course_id": c1["id"],
                                       "module_id": c1["modules"][0]["id"], "score": 67, "created_at": now_utc()})
    print(f"Seeded {len(DIRECTORY)} HRMS employees, {len(users)} LMS users, {len(courses)} courses")
    await run_migrations_and_bootstrap()


if __name__ == "__main__":
    asyncio.run(main())
