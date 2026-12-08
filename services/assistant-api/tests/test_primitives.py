from assistant_api import models, primitives


def test_models_reexports_primitives():
    assert models.new_id is primitives.new_id
    assert models.now_iso is primitives.now_iso
    assert models.TextSelector is primitives.TextSelector
    assert models.Emphasis is primitives.Emphasis
