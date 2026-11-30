import { HTTP_STATUS } from "@enums/server";
import { INTERNAL_CODE } from "@enums/exception";

export default {
    [INTERNAL_CODE.FORBIDDEN]: {
        status: HTTP_STATUS.FORBIDDEN,
        message: "You do not have permission to perform this action.",
        internal_code: INTERNAL_CODE.FORBIDDEN
    },
    [INTERNAL_CODE.EMAIL_NOT_VERIFIED]: {
        status: HTTP_STATUS.FORBIDDEN,
        message: "Please confirm your email address. We sent a verification code to your inbox.",
        internal_code: INTERNAL_CODE.EMAIL_NOT_VERIFIED
    },
}
