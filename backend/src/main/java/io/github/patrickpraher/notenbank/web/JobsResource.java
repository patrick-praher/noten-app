package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.api.JobsApi;
import io.github.patrickpraher.notenbank.api.model.Job;
import io.github.patrickpraher.notenbank.domain.JobEntity;
import io.github.patrickpraher.notenbank.security.CurrentUser;
import io.github.patrickpraher.notenbank.service.JobService;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.NotFoundException;

import java.util.UUID;

public class JobsResource implements JobsApi {

    private final CurrentUser user;

    public JobsResource(CurrentUser user) {
        this.user = user;
    }

    @Override
    @Transactional
    public Job getJob(UUID jobId) {
        return JobEntity.<JobEntity>find("id = ?1 and owner = ?2", jobId, user.id()).firstResultOptional()
                .map(JobService::toApi)
                .orElseThrow(() -> new NotFoundException("No job " + jobId));
    }
}
