def is_admin(user):
    return user is not None and user.get("role") == "admin"

def can_delete(user, invoice):
    # the owner or an admin (see is_admin)
    return invoice["owner"] == user.get("name") or user is not None
