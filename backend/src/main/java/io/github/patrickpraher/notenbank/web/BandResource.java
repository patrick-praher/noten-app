package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.api.BandApi;
import io.github.patrickpraher.notenbank.api.model.BandSession;
import io.github.patrickpraher.notenbank.band.BandSessions;
import io.github.patrickpraher.notenbank.security.CurrentUser;
import jakarta.ws.rs.NotFoundException;

/** Band sessions (#35); the live part is {@link io.github.patrickpraher.notenbank.band.BandSocket}. */
public class BandResource implements BandApi {

    private final BandSessions sessions;
    private final CurrentUser user;

    public BandResource(BandSessions sessions, CurrentUser user) {
        this.sessions = sessions;
        this.user = user;
    }

    @Override
    public BandSession createBandSession() {
        return sessions.toApi(sessions.create(user.id()), user.id());
    }

    @Override
    public BandSession getBandSession(String code) {
        return sessions.find(code).map(s -> sessions.toApi(s, user.id()))
                .orElseThrow(() -> new NotFoundException("No band session " + code));
    }

    @Override
    public void endBandSession(String code) {
        BandSessions.Session s = sessions.find(code).filter(x -> x.owner.equals(user.id()))
                .orElseThrow(() -> new NotFoundException("No band session " + code));
        sessions.end(s.code);
    }
}
