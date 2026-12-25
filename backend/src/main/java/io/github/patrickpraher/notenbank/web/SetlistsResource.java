package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.api.SetlistsApi;
import io.github.patrickpraher.notenbank.api.model.Setlist;
import io.github.patrickpraher.notenbank.api.model.SetlistAppend;
import io.github.patrickpraher.notenbank.api.model.SetlistInput;
import io.github.patrickpraher.notenbank.api.model.SetlistSummary;
import io.github.patrickpraher.notenbank.service.SetlistService;

import java.util.List;
import java.util.UUID;

public class SetlistsResource implements SetlistsApi {

    private final SetlistService setlists;

    public SetlistsResource(SetlistService setlists) {
        this.setlists = setlists;
    }

    @Override
    public List<SetlistSummary> listSetlists() {
        return setlists.list();
    }

    @Override
    public Setlist createSetlist(SetlistInput setlistInput) {
        return setlists.create(setlistInput);
    }

    @Override
    public Setlist getSetlist(UUID setlistId) {
        return setlists.find(setlistId);
    }

    @Override
    public Setlist updateSetlist(UUID setlistId, String ifMatch, SetlistInput setlistInput) {
        return setlists.update(setlistId, PiecesResource.parseVersion(ifMatch), setlistInput);
    }

    @Override
    public void deleteSetlist(UUID setlistId) {
        setlists.delete(setlistId);
    }

    @Override
    public Setlist appendToSetlist(UUID setlistId, SetlistAppend setlistAppend) {
        return setlists.append(setlistId, setlistAppend.getPieceIds());
    }
}
