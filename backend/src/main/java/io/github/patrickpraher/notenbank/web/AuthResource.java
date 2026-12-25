package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.api.AuthApi;
import io.github.patrickpraher.notenbank.api.model.ClaimResult;
import io.github.patrickpraher.notenbank.api.model.CurrentUser;
import io.github.patrickpraher.notenbank.service.ClaimService;
import io.quarkus.oidc.OidcSession;
import jakarta.enterprise.inject.Instance;
import jakarta.ws.rs.RedirectionException;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.UriInfo;

import java.net.URI;
import java.util.regex.Pattern;

public class AuthResource implements AuthApi {

    /** Only paths inside this app – no scheme, no host, no protocol-relative "//evil". */
    private static final Pattern SAFE_RETURN = Pattern.compile("^/(?![/\\\\])[^\\s]*$");

    private final io.github.patrickpraher.notenbank.security.CurrentUser user;
    private final ClaimService claims;
    private final io.github.patrickpraher.notenbank.service.ShareService shares;
    private final Instance<OidcSession> session;

    @Context
    UriInfo uriInfo;

    public AuthResource(io.github.patrickpraher.notenbank.security.CurrentUser user, ClaimService claims,
                        io.github.patrickpraher.notenbank.service.ShareService shares, Instance<OidcSession> session) {
        this.shares = shares;
        this.user = user;
        this.claims = claims;
        this.session = session;
    }

    @Override
    public CurrentUser getCurrentUser() {
        CurrentUser u = new CurrentUser();
        u.setId(user.id());
        u.setName(user.displayName());
        u.setEmail(user.email().orElse(null));
        u.setAuthEnabled(user.authEnabled());
        u.setUnclaimedPieces(user.authEnabled() ? claims.unclaimed() : 0L);
        if (user.authEnabled()) {
            shares.seen(u.getName()); // others can share with this user from now on (#34)
        }
        return u;
    }

    @Override
    public ClaimResult claimLocalData() {
        ClaimResult r = new ClaimResult();
        r.setClaimed(user.authEnabled() ? claims.claim(user.id()) : 0L);
        return r;
    }

    /**
     * Reached by a browser navigation. With login enabled the HTTP permission on /api/* makes
     * Quarkus run the OIDC code flow first; afterwards the user lands on {@code returnTo}.
     */
    @Override
    public void login(String returnTo) {
        throw new RedirectionException(303, appUri(safeReturnTo(returnTo)));
    }

    /**
     * Quarkus finishes the code flow on this path itself; a request only gets here with a session
     * that already exists (e.g. the provider forwarded the browser twice). Go to the start page.
     */
    @Override
    public void loginCallback(String code, String state) {
        throw new RedirectionException(303, appUri("/"));
    }

    @Override
    public void logout() {
        if (user.authEnabled() && session.isResolvable()) {
            session.get().logout().await().indefinitely();
        }
    }

    /**
     * Absolute URI of a path of the web app. A relative Location would be resolved against the
     * API base (/api/v1/) by JAX-RS, so "/" would end up as /api/v1/.
     */
    private URI appUri(String path) {
        return uriInfo.getBaseUri().resolve(path);
    }

    static String safeReturnTo(String returnTo) {
        return returnTo != null && SAFE_RETURN.matcher(returnTo).matches() ? returnTo : "/";
    }
}
