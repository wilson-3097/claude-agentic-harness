def is_admin(user):
    return user is not None and user.get("role") == "admin"
