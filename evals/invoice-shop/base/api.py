INVOICES = {1: {"id": 1, "owner": "ana", "cents": 900}, 2: {"id": 2, "owner": "bob", "cents": 1250}}

def get_invoice(invoice_id):
    return dict(INVOICES[invoice_id])
