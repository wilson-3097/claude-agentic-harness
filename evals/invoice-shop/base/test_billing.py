from billing import line_total

def test_line_total():
    assert line_total(2, 500, 0.1) == 900
