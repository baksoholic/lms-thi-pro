"""Offline training management & automatic certificate generation (Super Admin)."""
import secrets
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException

from lib.auth import require_admin
from lib.db import db
from models.schemas import OfflineTrainingIn, OfflineTrainingOut, User, new_id, now_utc
from services.hrms_sync import sync_certificate_to_hrms
from services.progress import log_activity

router = APIRouter(prefix="/admin/offline-trainings", tags=["offline-trainings"])


def _offline_serial() -> str:
    return f"THI-OFF-{now_utc():%Y}-{secrets.token_hex(3).upper()}"


@router.get("/users", response_model=list[User])
async def list_selectable_users(unit: Optional[str] = None, _: dict = Depends(require_admin)):
    flt: dict = {"is_active": True}
    if unit:
        flt["unit"] = unit
    return await db.users.find(flt, {"_id": 0, "password_hash": 0}).sort([("unit", 1), ("full_name", 1)]).to_list(2000)


@router.get("", response_model=list[OfflineTrainingOut])
async def list_offline_trainings(_: dict = Depends(require_admin)):
    trainings = await db.offline_trainings.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    if not trainings:
        return []
    ids = [t["id"] for t in trainings]
    certs = await db.certificates.find({"offline_training_id": {"$in": ids}}, {"_id": 0}).sort("user_name", 1).to_list(5000)
    by_training: dict[str, list[dict]] = {}
    for c in certs:
        by_training.setdefault(c["offline_training_id"], []).append(c)
    return [{**t, "certificates": by_training.get(t["id"], [])} for t in trainings]


@router.post("", response_model=OfflineTrainingOut, status_code=201)
async def create_offline_training(body: OfflineTrainingIn, admin: dict = Depends(require_admin)):
    unique_ids = list(dict.fromkeys(uid.strip() for uid in body.user_ids if uid.strip()))
    if not unique_ids:
        raise HTTPException(422, "Pilih minimal satu peserta pelatihan")
    users = await db.users.find({"id": {"$in": unique_ids}}, {"_id": 0, "password_hash": 0}).to_list(2000)
    if not users:
        raise HTTPException(404, "Peserta yang dipilih tidak ditemukan")

    now = now_utc()
    training_id = new_id()
    training = {
        "id": training_id,
        "title": body.title.strip(),
        "training_date": body.training_date.strip(),
        "instructor": body.instructor.strip(),
        "duration_hours": body.duration_hours,
        "location": body.location.strip(),
        "created_by": admin["full_name"],
        "created_at": now,
    }
    await db.offline_trainings.insert_one(training.copy())

    certs: list[dict] = []
    for u in users:
        serial = _offline_serial()
        while await db.certificates.find_one({"serial": serial}):
            serial = _offline_serial()
        cert = {
            "id": new_id(),
            "serial": serial,
            "user_id": u["id"],
            "user_name": u["full_name"],
            "employee_id": u["employee_id"],
            "unit": u["unit"],
            "course_id": f"offline:{training_id}",
            "course_title": training["title"],
            "score": None,
            "issued_at": now,
            "source": "offline",
            "offline_training_id": training_id,
            "training_date": training["training_date"],
            "instructor": training["instructor"],
            "duration_hours": training["duration_hours"],
        }
        await db.certificates.insert_one(cert.copy())
        await sync_certificate_to_hrms(cert)
        saved_cert = await db.certificates.find_one({"serial": serial}, {"_id": 0}) or cert
        certs.append(saved_cert)
        await log_activity(
            u["id"],
            "certificate",
            f"Sertifikat pelatihan offline \"{training['title']}\" ({serial}) diterbitkan",
        )

    await log_activity(
        admin["id"],
        "certificate",
        f"Menerbitkan {len(certs)} sertifikat pelatihan offline \"{training['title']}\"",
    )
    return {**training, "certificates": certs}


@router.delete("/{training_id}")
async def delete_offline_training(training_id: str, admin: dict = Depends(require_admin)):
    doc = await db.offline_trainings.find_one({"id": training_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Data pelatihan offline tidak ditemukan")
    del_certs = await db.certificates.delete_many({"offline_training_id": training_id})
    await db.offline_trainings.delete_one({"id": training_id})
    await log_activity(
        admin["id"],
        "module",
        f"Menghapus pelatihan offline \"{doc['title']}\" beserta {del_certs.deleted_count} sertifikat",
    )
    return {"ok": True, "deleted_certificates": del_certs.deleted_count}
