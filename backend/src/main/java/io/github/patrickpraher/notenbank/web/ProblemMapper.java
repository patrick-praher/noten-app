package io.github.patrickpraher.notenbank.web;

import io.github.patrickpraher.notenbank.api.model.Problem;
import io.github.patrickpraher.notenbank.api.model.ProblemViolationsInner;
import jakarta.persistence.OptimisticLockException;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.ConstraintViolationException;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import org.hibernate.StaleObjectStateException;
import org.jboss.logging.Logger;
import org.jboss.resteasy.reactive.server.ServerExceptionMapper;

/** Maps exceptions to RFC 9457 Problem Details ({@code application/problem+json}). */
public class ProblemMapper {

    public static final String PROBLEM_JSON = "application/problem+json";
    private static final Logger LOG = Logger.getLogger(ProblemMapper.class);

    @ServerExceptionMapper
    public Response webApplication(WebApplicationException e) {
        int status = e.getResponse().getStatus();
        if (status >= 300 && status < 400) {
            return e.getResponse();
        }
        return problem(status, e.getResponse().getStatusInfo().getReasonPhrase(), e.getMessage()).build();
    }

    @ServerExceptionMapper
    public Response validation(ConstraintViolationException e) {
        Problem p = problemBody(400, "Bad Request", "Validation failed");
        for (ConstraintViolation<?> v : e.getConstraintViolations()) {
            ProblemViolationsInner pv = new ProblemViolationsInner();
            pv.setField(fieldName(v.getPropertyPath().toString()));
            pv.setMessage(v.getMessage());
            p.addViolationsItem(pv);
        }
        return Response.status(400).type(PROBLEM_JSON).entity(p).build();
    }

    @ServerExceptionMapper({OptimisticLockException.class, StaleObjectStateException.class})
    public Response conflict(Exception e) {
        return problem(409, "Conflict", e.getMessage()).build();
    }

    @ServerExceptionMapper({io.quarkus.security.UnauthorizedException.class,
            io.quarkus.security.AuthenticationFailedException.class})
    public Response unauthorized(RuntimeException e) {
        return problem(401, "Unauthorized", "Login required").build();
    }

    @ServerExceptionMapper
    public Response forbidden(io.quarkus.security.ForbiddenException e) {
        return problem(403, "Forbidden", "Access denied").build();
    }

    @ServerExceptionMapper
    public Response unexpected(RuntimeException e) {
        LOG.error("Unexpected error", e);
        return problem(500, "Internal Server Error", "Unexpected error").build();
    }

    static Response.ResponseBuilder problem(int status, String title, String detail) {
        return Response.status(status).type(PROBLEM_JSON).entity(problemBody(status, title, detail));
    }

    private static Problem problemBody(int status, String title, String detail) {
        Problem p = new Problem();
        p.setStatus(status);
        p.setTitle(title);
        p.setDetail(detail);
        return p;
    }

    /** "updatePiece.pieceInput.title" → "title" */
    private static String fieldName(String path) {
        String[] parts = path.split("\\.");
        return parts.length > 2 ? String.join(".", java.util.Arrays.copyOfRange(parts, 2, parts.length)) : path;
    }
}
