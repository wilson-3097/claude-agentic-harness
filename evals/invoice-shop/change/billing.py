def line_total(quantity, unit_cents, discount):
    return int(quantity * unit_cents * (1 - discount))

def apply_tax(total_cents, rate):
    return total_cents * (1 + rate)
