package rma.project.rma.security;

import rma.project.rma.entity.UserRole;

public record UserPrincipal(Long id, String email, UserRole role, boolean mustChangePassword) {}
