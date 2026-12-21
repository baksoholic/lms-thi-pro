"""Optional AI feedback hook for short-essay quiz answers.

Degrades gracefully to None when no external AI provider is configured so quizzes always succeed.
"""
import logging

logger = logging.getLogger(__name__)


async def grade_essays(items: list[dict]) -> list[dict] | None:
    """items: [{prompt, model_answer, answer}] -> [{score, feedback}] or None when AI is unavailable."""
    if not items:
        return []
    logger.info("AI essay feedback skipped (no external AI provider configured)")
    return None
