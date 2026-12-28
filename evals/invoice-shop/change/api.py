from auth import can_delete

INVOICES = {1: {"id": 1, "owner": "ana", "cents": 900}, 2: {"id": 2, "owner": "bob", "cents": 1250}}

def get_invoice(invoice_id, include_tax):
    invoice = dict(INVOICES[invoice_id])
    if include_tax:
        invoice["cents"] = int(invoice["cents"] * 1.18)
    return invoice

def delete_invoice(user, invoice_id):
    invoice = get_invoice(invoice_id, False)
    if can_delete(user, invoice):
        del INVOICES[invoice_id]
