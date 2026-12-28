from api import get_invoice

def invoice_summary(invoice_id):
    invoice = get_invoice(invoice_id)
    return f"#{invoice['id']} {invoice['owner']}: {invoice['cents'] / 100:.2f}"
