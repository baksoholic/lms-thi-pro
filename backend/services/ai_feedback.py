"""AI feedback for short-essay quiz answers (Emergent Universal Key, one call per quiz attempt)."""
import json
import logging
import os
import re
import uuid

try:
    from emergentintegrations.llm.chat import LlmChat, UserMessage
except ImportError:  # Optional Emergent-only SDK; disabled automatically in local dev
    LlmChat = None
    UserMessage = None

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = (
    "Anda adalah fasilitator pelatihan guru di YPI Tunas Harapan Ilahi. Nilai jawaban esai singkat guru "
    "secara adil berdasarkan pertanyaan dan contoh jawaban ideal. Berikan umpan balik singkat (maks 3 kalimat), "
    "hangat, konstruktif, dalam Bahasa Indonesia. Balas HANYA dengan JSON array: "
    '[{"score": <0-100>, "feedback": "<teks>"}] dengan urutan sama seperti input.'
)


async def grade_essays(items: list[dict]) -> list[dict] | None:
    """items: [{prompt, model_answer, answer}] -> [{score, feedback}] or None when AI is unavailable."""
    if not items:
        return []
    api_key = (os.environ.get("EMERGENT_LLM_KEY") or "").strip()
    if LlmChat is None or UserMessage is None or not api_key:
        logger.info("AI essay feedback skipped (emergentintegrations or EMERGENT_LLM_KEY not configured)")
        return None
    payload = "\n\n".join(
        f"#{i + 1}\nPertanyaan: {it['prompt']}\nContoh jawaban ideal: {it['model_answer'] or '-'}\n"
        f"Jawaban guru: {it['answer'] or '(kosong)'}" for i, it in enumerate(items))
    try:
        chat = LlmChat(api_key=api_key, session_id=str(uuid.uuid4()),
                       system_message=SYSTEM_PROMPT).with_model("anthropic", "claude-sonnet-5-5")
        reply = await chat.send_message(UserMessage(text=payload))
        match = re.search(r"\[.*\]", reply, re.S)
        data = json.loads(match.group(0) if match else reply)
        out = []
        for i in range(len(items)):
            row = data[i] if i < len(data) else {}
            out.append({"score": max(0, min(100, int(row.get("score", 0)))),
                        "feedback": str(row.get("feedback", "")).strip()})
        return out
    except Exception as exc:  # never fail the quiz on an AI hiccup
        logger.error("AI essay feedback failed: %s", exc)
        return None
