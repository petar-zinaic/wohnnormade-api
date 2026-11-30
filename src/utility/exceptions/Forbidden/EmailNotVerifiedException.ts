import HttpException from "../HttpException";

import config from "./exceptions";

import { INTERNAL_CODE } from "@enums/exception";

export default class EmailNotVerifiedException extends HttpException {
    constructor(){
        super(config[INTERNAL_CODE.EMAIL_NOT_VERIFIED]);
    }
}
