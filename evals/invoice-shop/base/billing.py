def line_total(quantity, unit_cents, discount):
    return round(quantity * unit_cents * (1 - discount))
