import hashlib

import pytest
from fixtures_text import NOTES, QUOTES, RESUME, SOURCES
from graph_helpers import GraphBuilder

from assistant_api.graph.evidence import (
    QuoteError,
    basis_after_text_edit,
    canonical_sha256,
    initial_basis,
    locate_quote,
    locator,
    make_quote_ref,
    make_source,
    missing_numbers,
    number_tokens,
    resolve_locator,
    span_sha256,
    text_sha256,
    verify_quote_ref,
)
from assistant_api.graph.models import QuoteRef
from assistant_api.graph.rules import validate_graph


def source(key: str):
    label, kind, text, _length, _sha = SOURCES[key]
    return make_source(label, kind, text, added_by="writer")


@pytest.mark.parametrize("key", sorted(SOURCES))
def test_fixture_texts_match_the_lengths_and_hashes_of_6_1(key):
    _label, _kind, text, length, sha = SOURCES[key]
    assert len(text) == length
    assert hashlib.sha256(text.encode("utf-8")).hexdigest() == sha
    assert text_sha256(text) == sha
    assert source(key).text_sha256 == sha


@pytest.mark.parametrize(("key", "expected_locator", "exact"), QUOTES)
def test_each_quote_of_6_1_resolves_to_its_locator(key, expected_locator, exact):
    src = source(key)
    start, end = locate_quote(src.text, exact)
    assert f"chars:{start}-{end}" == expected_locator
    ref = make_quote_ref(src, exact)
    assert locator(ref) == expected_locator
    assert ref.exact == exact
    assert resolve_locator(expected_locator, src) == exact
    assert verify_quote_ref(src, ref) is None


def test_january_alone_is_ambiguous():
    with pytest.raises(QuoteError) as err:
        locate_quote(NOTES, "January")
    assert err.value.code == "quote_ambiguous"


def test_january_with_a_prefix_resolves_to_381_388():
    assert locate_quote(NOTES, "January", prefix="week of 11 ") == (381, 388)
    assert [i for i in range(len(NOTES)) if NOTES.startswith("January", i)] == [167, 230, 381, 417]


def test_suffix_also_tells_matches_apart():
    assert locate_quote(NOTES, "January", suffix=" with failing") == (230, 237)


def test_prefix_that_leaves_two_matches_is_still_ambiguous():
    with pytest.raises(QuoteError) as err:
        locate_quote(NOTES, "January", suffix=".")
    assert err.value.code == "quote_ambiguous"


def test_invented_quote_is_not_found():
    with pytest.raises(QuoteError) as err:
        locate_quote(RESUME, "team of 6")
    assert err.value.code == "quote_not_found"
    with pytest.raises(QuoteError) as err:
        make_quote_ref(source("resume"), "team of 6")
    assert err.value.code == "quote_not_found"


def test_flexible_whitespace_finds_a_quote_across_a_line_break():
    copied = "No earlier build is available. - If we cut over"
    with pytest.raises(QuoteError):
        locate_quote(NOTES, copied)
    start, end = locate_quote(NOTES, copied, flexible_whitespace=True)
    assert NOTES[start:end] == "No earlier build is available.\n- If we cut over"
    notes = source("notes")
    ref = make_quote_ref(notes, copied, flexible_whitespace=True)
    assert ref.exact == "No earlier build is available.\n- If we cut over"
    assert verify_quote_ref(notes, ref) is None


def test_quote_ref_keeps_context_and_hashes_its_span():
    src = source("notes")
    ref = make_quote_ref(src, "January", prefix="week of 11 ")
    assert (ref.char_start, ref.char_end) == (381, 388)
    assert ref.prefix == NOTES[381 - 32 : 381]
    assert ref.suffix == NOTES[388 : 388 + 32]
    assert ref.span_sha256 == span_sha256(src.id, 381, 388, "January")
    assert ref.span_sha256 == canonical_sha256(
        {"source_id": src.id, "start": 381, "end": 388, "exact": "January"}
    )


def test_canonical_sha256_is_key_order_independent_and_keeps_unicode():
    assert canonical_sha256({"b": 1, "a": "é"}) == canonical_sha256({"a": "é", "b": 1})
    assert canonical_sha256({"a": "é"}) == hashlib.sha256('{"a":"é"}'.encode()).hexdigest()


def test_quote_ref_survives_json_and_still_verifies():
    src = source("resume")
    ref = make_quote_ref(src, "runtime fell from 6 hours to 50 minutes")
    back = QuoteRef.model_validate_json(ref.model_dump_json())
    assert back == ref
    assert verify_quote_ref(src, back) is None


def test_altered_source_text_makes_the_quote_invalid():
    src = source("notes")
    ref = make_quote_ref(src, "11 of 38 merchant accounts still fail reconciliation")
    altered = src.model_copy(update={"text": src.text.replace("11 of 38", "12 of 38")})
    assert verify_quote_ref(altered, ref) == "quote_invalid"
    # Even with a recomputed source hash, the slice no longer matches.
    rehashed = altered.model_copy(update={"text_sha256": text_sha256(altered.text)})
    assert verify_quote_ref(rehashed, ref) == "quote_invalid"
    # A forged span hash is caught too.
    forged = ref.model_copy(update={"span_sha256": "0" * 64})
    assert verify_quote_ref(src, forged) == "quote_invalid"
    # So is a ref pointing at another source.
    assert verify_quote_ref(source("resume"), ref) == "quote_invalid"


def test_stored_graph_with_a_tampered_source_fails_closed():
    b = GraphBuilder()
    b.source("Cutover notes", NOTES)
    src = b.graph.sources[0]
    ref = make_quote_ref(src, "11 of 38 merchant accounts still fail reconciliation")
    point = b.point("The billing data is not ready.")
    ev = b.evidence("Eleven of 38 accounts still fail.", point, basis="quoted", quote=ref)
    graph = b.build()
    assert validate_graph(graph) == []
    graph.sources[0].text = graph.sources[0].text.replace("11 of 38", "12 of 38")
    assert [(code, node) for code, _msg, node in validate_graph(graph)] == [("quote_invalid", ev)]


def test_quote_into_a_missing_source_is_quote_invalid():
    b = GraphBuilder()
    src = source("notes")
    ref = make_quote_ref(src, "the ledger fix ships on 9 January")
    point = b.point("The fix lands too late.")
    ev = b.evidence("The fix ships on 9 January.", point, basis="quoted", quote=ref)
    assert [(c, n) for c, _m, n in validate_graph(b.build())] == [("quote_invalid", ev)]


@pytest.mark.parametrize(
    "bad", ["chars:5", "chars:9-3", "chars:400-500", "lines:1-2", "chars:-1-4"]
)
def test_bad_locators_are_rejected(bad):
    with pytest.raises(QuoteError) as err:
        resolve_locator(bad, source("notes"))
    assert err.value.code == "quote_invalid"


def test_number_tokens_are_whole_tokens():
    assert number_tokens("14 January") == {"14"}
    assert "4" not in number_tokens("14 January")
    assert number_tokens(NOTES) == {"4", "6", "7", "9", "11", "14", "28", "38"}
    assert number_tokens(RESUME) == {"4", "6", "50", "120", "2017", "2019", "2026"}
    assert number_tokens("E1 and Q3 are labels, 38. is a number") == {"38"}


def test_number_check_against_the_notes():
    assert missing_numbers("Last time that took 5 working days.", NOTES) == ["5"]
    assert missing_numbers("Last time that took 6 working days.", NOTES) == []
    assert missing_numbers("7 working days", NOTES) == []  # "7 December" is in the notes
    assert missing_numbers("We have 4 days and 14 weeks.", "Only 14 here.") == ["4"]


def test_basis_of_new_evidence_follows_the_channel():
    ref = make_quote_ref(source("notes"), "the ledger fix ships on 9 January")
    assert initial_basis("model", None) == "unconfirmed"
    assert initial_basis("board", None) == "stated"
    assert initial_basis("model", ref) == "quoted"
    assert initial_basis("board", ref) == "quoted"


def test_basis_after_a_text_edit():
    assert basis_after_text_edit("quoted", "model") == "quoted"
    assert basis_after_text_edit("quoted", "board") == "quoted"
    assert basis_after_text_edit("stated", "model") == "unconfirmed"
    assert basis_after_text_edit("stated", "board") == "stated"
    assert basis_after_text_edit("unconfirmed", "board") == "unconfirmed"
    assert basis_after_text_edit("unconfirmed", "model") == "unconfirmed"
