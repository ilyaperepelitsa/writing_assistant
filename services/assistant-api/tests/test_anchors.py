from assistant_api.anchors import apply_replacement, locate_selector, selector_for


def test_selector_matches_exact_revision_text():
    text = "Alpha beta gamma."
    selector = selector_for(text, "rev_1", 6, 10, "span")

    match = locate_selector(text, selector)

    assert match is not None
    assert (match.start, match.end, match.confidence) == (6, 10, 1.0)


def test_selector_can_recover_unique_moved_text():
    text = "Alpha beta gamma."
    selector = selector_for(text, "rev_1", 6, 10, "span")
    moved = "Intro. Alpha beta gamma."

    assert apply_replacement(moved, selector, "BETA") == "Intro. Alpha BETA gamma."


def test_selector_rejects_missing_text():
    text = "Alpha beta gamma."
    selector = selector_for(text, "rev_1", 6, 10, "span")

    try:
        apply_replacement("Alpha theta gamma.", selector, "BETA")
    except ValueError as exc:
        assert "selector no longer matches" in str(exc)
    else:
        raise AssertionError("stale selector should not apply")
