package io.github.patrickpraher.noten.security;

import jakarta.enterprise.context.RequestScoped;

/**
 * The user the current request acts for. Every piece belongs to an owner.
 * Until OIDC login is implemented (issue #4) everything belongs to a single local user.
 */
@RequestScoped
public class CurrentUser {

    public static final String LOCAL_USER = "local";

    public String id() {
        return LOCAL_USER;
    }
}
