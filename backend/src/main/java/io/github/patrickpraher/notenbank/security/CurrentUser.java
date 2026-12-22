package io.github.patrickpraher.notenbank.security;

import io.quarkus.security.UnauthorizedException;
import io.quarkus.security.identity.SecurityIdentity;
import jakarta.enterprise.context.RequestScoped;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.eclipse.microprofile.jwt.JsonWebToken;

import java.security.Principal;
import java.util.Optional;

/**
 * The user the current request acts for; every piece belongs to an owner.
 * With login enabled ({@code notenbank.auth.enabled}) the owner is the OIDC subject ({@code sub});
 * without login (development) everything belongs to the single {@link #LOCAL_USER}.
 */
@RequestScoped
public class CurrentUser {

    /** Owner of all data when the server runs without login – and of data created before login was enabled. */
    public static final String LOCAL_USER = "local";

    private final SecurityIdentity identity;
    private final boolean authEnabled;

    public CurrentUser(SecurityIdentity identity, @ConfigProperty(name = "notenbank.auth.enabled") boolean authEnabled) {
        this.identity = identity;
        this.authEnabled = authEnabled;
    }

    public boolean authEnabled() {
        return authEnabled;
    }

    public String id() {
        if (identity.isAnonymous()) {
            if (authEnabled) {
                // defence in depth: the HTTP permission already rejects anonymous API calls
                throw new UnauthorizedException();
            }
            return LOCAL_USER;
        }
        return identity.getPrincipal().getName();
    }

    /** Name to show in the UI: Synology sends {@code username}, other providers {@code preferred_username}/{@code name}. */
    public String displayName() {
        if (identity.isAnonymous()) {
            return "Lokaler Benutzer";
        }
        return claim("username").or(() -> claim("preferred_username")).or(() -> claim("name"))
                .or(() -> claim("email")).orElse(identity.getPrincipal().getName());
    }

    public Optional<String> email() {
        return identity.isAnonymous() ? Optional.empty() : claim("email");
    }

    private Optional<String> claim(String name) {
        Principal p = identity.getPrincipal();
        if (p instanceof JsonWebToken jwt && jwt.getClaim(name) instanceof Object value) {
            String s = value.toString().replaceAll("^\"|\"$", "");
            return s.isBlank() ? Optional.empty() : Optional.of(s);
        }
        return Optional.empty();
    }
}
